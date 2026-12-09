/* Las dos secciones de webinars de la Academia (decisión del 08/12/2026):
   - Próximos: eventos publicados que no han terminado. En la Academia van en carrusel (ProximosCarrusel); aquí, la lista completa.
   - Anteriores: grabaciones en YouTube de webinars que ya concluyeron. Solo aparecen los que tienen su video y solo los ven
     usuarios con sesión iniciada (GET /api/me/grabaciones; el admin, GET /api/admin/grabaciones). */
import { Link } from "react-router";
import { estadoWebinar, normalize, type WebinarGrabacion, type WebinarSummary } from "@kiron/shared";
import { ApiStatus, Icon } from "../../components";
import { Notice } from "../../components/ui";
import { useI18n, useT } from "../../i18n";
import { useApi } from "../../lib/api";
import { openModal } from "../../state/modal";
import { useSession } from "../../state/session";
import { requireSession } from "../auth";
import { Flyer } from "./Flyer";

const tituloDe = (w: WebinarSummary, lang: string) => (lang === "en" && w.tituloEn ? w.tituloEn : w.titulo);

/* ajustar: la portada toma la medida del flyer, sin recortarlo (página de próximos webinars). */
function WebinarCard({ w, onPlay, ajustar = false }: { w: WebinarSummary; onPlay?: () => void; ajustar?: boolean }) {
  const t = useT();
  const { lang } = useI18n();
  const cuerpo = (
    <>
      <div className={ajustar && w.flyer ? "ccover tone-a ccover-ajustado" : "ccover tone-a"}>
        <div className="cbg" />
        <Icon name={onPlay ? "circle-play" : "video"} className="cico" />
        {w.flyer ? <Flyer className="cimg" src={w.flyer} alt="" ajustar={ajustar} onError={(e) => e.currentTarget.parentElement?.remove()} /> : null}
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

export function VerMas({ to, label }: { to: string; label: string }) {
  const t = useT();
  return (
    <div style={{ textAlign: "center", marginTop: 24 }}>
      <Link className="btn btn-ghost" to={to}>
        {t(label)} <Icon name="arrow-right" />
      </Link>
    </div>
  );
}

/* Eventos publicados que no han terminado, del más cercano al más lejano (página "Ver más"; la Academia usa el carrusel). */
export function ProximosWebinars({ busqueda = "" }: { busqueda?: string }) {
  const t = useT();
  const list = useApi<WebinarSummary[]>("/api/webinars");
  const ahora = Date.now();
  if (!list.data) return <ApiStatus loading={list.loading} error={list.error} onRetry={list.refetch} />;
  const todos = list.data
    .filter((w) => ["programado", "en_vivo"].includes(estadoWebinar(w, ahora)))
    .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  const visibles = todos.filter((w) => coincide(w, busqueda));
  if (!todos.length) return <Notice>{t("Por ahora no hay webinars programados. Te avisaremos cuando se publique el siguiente.")}</Notice>;
  if (!visibles.length) return <Notice>{t("Ningún webinar coincide con tu búsqueda.")}</Notice>;
  return (
    <div className="grid-p three">
      {visibles.map((w) => (
        <WebinarCard key={w.slug} w={w} ajustar />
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

function ListaGrabaciones({ limite, busqueda = "", admin = false }: { limite?: number; busqueda?: string; admin?: boolean }) {
  const t = useT();
  const { lang } = useI18n();
  const list = useApi<WebinarGrabacion[]>(admin ? "/api/admin/grabaciones" : "/api/me/grabaciones");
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

/* Grabaciones: cualquiera con sesión iniciada, médico o admin (09/12/2026). */
export function GrabacionesWebinars({ limite, busqueda }: { limite?: number; busqueda?: string }) {
  const t = useT();
  const { role } = useSession();
  if (role)
    return (
      <>
        <ListaGrabaciones limite={limite} busqueda={busqueda} admin={role === "admin"} />
        {limite ? <VerMas to={ANTERIORES_HREF} label="Ver más grabaciones" /> : null}
      </>
    );
  return (
    <div className="panel wl-box">
      <Icon name="lock" />
      <div>
        <h3>{t("Grabaciones disponibles con sesión iniciada")}</h3>
        <p className="sub">{t("Inicia sesión o crea tu cuenta para ver los webinars anteriores.")}</p>
        <button className="btn btn-primary" type="button" onClick={() => requireSession("mvz", () => undefined)}>
          <Icon name="user" /> {t("Iniciar sesión")}
        </button>
      </div>
    </div>
  );
}
