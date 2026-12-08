/* Las dos secciones de webinars de la Academia (decisión del 08/12/2026):
   - Próximos: eventos publicados que no han terminado. El siguiente va en la tarjeta grande (NextWebinar); aquí, los demás.
   - Anteriores: grabaciones en YouTube de webinars que ya concluyeron. Solo aparecen los que tienen su video y solo los ven
     médicos con sesión iniciada (GET /api/me/grabaciones). */
import { Link } from "react-router";
import { estadoWebinar, normalize, type WebinarGrabacion, type WebinarSummary } from "@kiron/shared";
import { ApiStatus, Icon } from "../../components";
import { Notice } from "../../components/ui";
import { useI18n, useT } from "../../i18n";
import { useApi } from "../../lib/api";
import { openModal } from "../../state/modal";
import { useSession } from "../../state/session";
import { requireSession } from "../auth";

const tituloDe = (w: WebinarSummary, lang: string) => (lang === "en" && w.tituloEn ? w.tituloEn : w.titulo);

function WebinarCard({ w, onPlay }: { w: WebinarSummary; onPlay?: () => void }) {
  const t = useT();
  const { lang } = useI18n();
  const cuerpo = (
    <>
      <div className="ccover tone-a">
        <div className="cbg" />
        <Icon name={onPlay ? "circle-play" : "video"} className="cico" />
        {w.flyer ? <img className="cimg" src={w.flyer} alt="" loading="lazy" onError={(e) => e.currentTarget.remove()} /> : null}
        <span className="ccat">{t(onPlay ? "Grabación" : "Webinar")}</span>
      </div>
      <div className="cbody">
        <h3>{tituloDe(w, lang)}</h3>
        <div className="cmeta">
          <span>
            <Icon name="user" /> {w.grado} {w.ponente}
          </span>
          <span>
            <Icon name="calendar" /> {w.fecha}
            {onPlay ? null : ` · ${w.hora} Hrs`}
          </span>
        </div>
        <div className="price">
          <span className="free" style={{ color: "var(--web-blue)" }}>
            {t(onPlay ? "Ver grabación" : "Ver y registrarme")}
          </span>
        </div>
      </div>
    </>
  );
  return onPlay ? (
    <button type="button" className="ccard rv" onClick={onPlay} style={{ textAlign: "left", font: "inherit", padding: 0, cursor: "pointer" }}>
      {cuerpo}
    </button>
  ) : (
    <Link className="ccard rv" to={`/webinar/${w.slug}`}>
      {cuerpo}
    </Link>
  );
}

export const PROXIMOS_HREF = "/academia/webinars/proximos";
export const ANTERIORES_HREF = "/academia/webinars/anteriores";
/* Cuántos webinars muestra cada sección en la Academia; "Ver más" lleva a la página con todos. */
export const LIMITE_ACADEMIA = 3;

/* Búsqueda sin acentos por título (en los dos idiomas) o ponente. */
const coincide = (w: WebinarSummary, q: string) => !q || normalize(`${w.titulo} ${w.tituloEn} ${w.grado} ${w.ponente}`).includes(normalize(q));

function VerMas({ to, label }: { to: string; label: string }) {
  const t = useT();
  return (
    <div style={{ textAlign: "center", marginTop: 24 }}>
      <Link className="btn btn-ghost" to={to}>
        {t(label)} <Icon name="arrow-right" />
      </Link>
    </div>
  );
}

/* Eventos publicados que no han terminado, del más cercano al más lejano. excluir: el que ya se muestra en grande. */
export function ProximosWebinars({ excluir, limite, busqueda = "" }: { excluir?: string; limite?: number; busqueda?: string }) {
  const t = useT();
  const list = useApi<WebinarSummary[]>("/api/webinars");
  const ahora = Date.now();
  if (!list.data) return limite ? null : <ApiStatus loading={list.loading} error={list.error} onRetry={list.refetch} />;
  const todos = list.data
    .filter((w) => w.slug !== excluir && ["programado", "en_vivo"].includes(estadoWebinar(w, ahora)))
    .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  if (limite) {
    return (
      <>
        {todos.length ? (
          <>
            <h3 className="h-md" style={{ margin: "40px 0 18px" }}>
              {t("Más webinars programados")}
            </h3>
            <div className="grid-p three">
              {todos.slice(0, limite).map((w) => (
                <WebinarCard key={w.slug} w={w} />
              ))}
            </div>
          </>
        ) : null}
        <VerMas to={PROXIMOS_HREF} label="Ver más webinars próximos" />
      </>
    );
  }
  const visibles = todos.filter((w) => coincide(w, busqueda));
  if (!todos.length) return <Notice>{t("Por ahora no hay webinars programados. Te avisaremos cuando se publique el siguiente.")}</Notice>;
  if (!visibles.length) return <Notice>{t("Ningún webinar coincide con tu búsqueda.")}</Notice>;
  return (
    <div className="grid-p three">
      {visibles.map((w) => (
        <WebinarCard key={w.slug} w={w} />
      ))}
    </div>
  );
}

function Reproductor({ w }: { w: WebinarGrabacion }) {
  const t = useT();
  return (
    <div className="modal-b">
      <div style={{ position: "relative", aspectRatio: "16 / 9", background: "#000", borderRadius: 12, overflow: "hidden" }}>
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${w.video}?autoplay=1&rel=0`}
          title={t("Grabación del webinar")}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
        />
      </div>
      <p className="sub" style={{ marginTop: 12 }}>
        {w.grado} {w.ponente} · {w.fecha}
      </p>
    </div>
  );
}

function ListaGrabaciones({ limite, busqueda = "" }: { limite?: number; busqueda?: string }) {
  const t = useT();
  const { lang } = useI18n();
  const list = useApi<WebinarGrabacion[]>("/api/me/grabaciones");
  if (!list.data) return <ApiStatus loading={list.loading} error={list.error} onRetry={list.refetch} />;
  if (!list.data.length) return <Notice>{t("Todavía no hay grabaciones. Aquí aparecerán los webinars anteriores en cuanto se suba su video.")}</Notice>;
  const visibles = limite ? list.data.slice(0, limite) : list.data.filter((w) => coincide(w, busqueda));
  if (!visibles.length) return <Notice>{t("Ningún webinar coincide con tu búsqueda.")}</Notice>;
  return (
    <div className="grid-p three">
      {visibles.map((w) => (
        <WebinarCard key={w.slug} w={w} onPlay={() => openModal({ title: tituloDe(w, lang), content: <Reproductor w={w} /> })} />
      ))}
    </div>
  );
}

/* Grabaciones: solo médicos con sesión iniciada (decisión del 08/12/2026). */
export function GrabacionesWebinars({ limite, busqueda }: { limite?: number; busqueda?: string }) {
  const t = useT();
  const { role } = useSession();
  if (role === "mvz")
    return (
      <>
        <ListaGrabaciones limite={limite} busqueda={busqueda} />
        {limite ? <VerMas to={ANTERIORES_HREF} label="Ver más grabaciones" /> : null}
      </>
    );
  if (role === "admin") return <Notice icon="shield-check">{t("Las grabaciones son para médicos con sesión iniciada. Inicia sesión como médico para verlas.")}</Notice>;
  return (
    <div className="panel wl-box">
      <Icon name="lock" />
      <div>
        <h3>{t("Grabaciones exclusivas para médicos veterinarios")}</h3>
        <p className="sub">{t("Inicia sesión o crea tu cuenta para ver los webinars anteriores.")}</p>
        <button className="btn btn-primary" type="button" onClick={() => requireSession("mvz", () => undefined)}>
          <Icon name="user" /> {t("Iniciar sesión")}
        </button>
      </div>
    </div>
  );
}
