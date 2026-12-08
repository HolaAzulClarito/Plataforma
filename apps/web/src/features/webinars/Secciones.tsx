/* Las dos secciones de webinars de la Academia (decisión del 08/12/2026):
   - Próximos: eventos publicados que no han terminado. El siguiente va en la tarjeta grande (NextWebinar); aquí, los demás.
   - Anteriores: grabaciones en YouTube de webinars que ya concluyeron. Solo aparecen los que tienen su video y solo los ven
     médicos con sesión iniciada (GET /api/me/grabaciones). */
import { Link } from "react-router";
import { estadoWebinar, type WebinarGrabacion, type WebinarSummary } from "@kiron/shared";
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

/* Eventos programados además del siguiente (que ya se muestra en grande). */
export function ProximosWebinars({ siguiente }: { siguiente?: string }) {
  const t = useT();
  const list = useApi<WebinarSummary[]>("/api/webinars");
  const ahora = Date.now();
  const otros = (list.data ?? []).filter((w) => w.slug !== siguiente && estadoWebinar(w, ahora) !== "concluido" && estadoWebinar(w, ahora) !== "borrador");
  if (!otros.length) return null;
  return (
    <>
      <h3 className="h-md" style={{ margin: "40px 0 18px" }}>
        {t("Más webinars programados")}
      </h3>
      <div className="grid-p three">
        {otros.map((w) => (
          <WebinarCard key={w.slug} w={w} />
        ))}
      </div>
    </>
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

function ListaGrabaciones() {
  const t = useT();
  const { lang } = useI18n();
  const list = useApi<WebinarGrabacion[]>("/api/me/grabaciones");
  if (!list.data) return <ApiStatus loading={list.loading} error={list.error} onRetry={list.refetch} />;
  if (!list.data.length) return <Notice>{t("Todavía no hay grabaciones. Aquí aparecerán los webinars anteriores en cuanto se suba su video.")}</Notice>;
  return (
    <div className="grid-p three">
      {list.data.map((w) => (
        <WebinarCard key={w.slug} w={w} onPlay={() => openModal({ title: tituloDe(w, lang), content: <Reproductor w={w} /> })} />
      ))}
    </div>
  );
}

export function GrabacionesWebinars() {
  const t = useT();
  const { role } = useSession();
  if (role === "mvz") return <ListaGrabaciones />;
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
