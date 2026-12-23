/* /webinar/:slug (webinarLanding() del demo): landing del webinar, registro, sala en vivo simulada, asistencia con
   puntos y constancia, y .ics. Estado del médico desde la API (GET/POST /api/me/webinars/:slug...).
   Con sesión real (VITE_AUTH_MODE=supabase) no hay nada simulado: sin barra "Vista del demo", sin "Simular minutos",
   sin conectados ni preguntas de ejemplo y sin grabación de ejemplo. La asistencia no se registra mientras el reproductor
   no mida los minutos (la API responde 409; decisión del 07/12/2026), y la página lo dice. */
import { useState, type FormEvent } from "react";
import { Link, Navigate, useParams } from "react-router";
import { isoToMx, VISTA_MINIMA_WEBINAR, youtubeId, type MyWebinarStatus, type NextWebinar, type WebinarGrabacion, type WebinarSummary } from "@kiron/shared";
import { ApiStatus, Countdown, Icon } from "../../components";
import { useI18n, useT } from "../../i18n";
import { ApiError, apiPost, useApi } from "../../lib/api";
import { esAuthReal } from "../../lib/authMode";
import { useNow } from "../../lib/time";
import { useStore } from "../../state/createStore";
import { getSession, hasRole, useSession } from "../../state/session";
import { toast } from "../../state/toasts";
import { requireSession } from "../auth";
import { ConstanciaNoDisponible } from "../academia/ConstanciaNoDisponible";
import { downloadCertificate } from "../academia/print";
import { refreshMe } from "../panel/useMe";
import { NotFound } from "../sitio/NotFound";
import { registerWebinar, useWebinarStatus, webinarRegStore, webinarViewStore, type WebinarView } from "./actions";
import { ASISTENCIA_SIN_MEDICION, webinarTimeZones } from "./status";
import { VideoMedido } from "./VideoMedido";

const VIEWS: Array<[WebinarView, string]> = [
  ["antes", "Antes del evento"],
  ["vivo", "En vivo"],
  ["concluido", "Concluido"],
];

const SAMPLE_QS: Array<[string, string]> = [
  ["MVZ Paola R.", "¿La grabación queda disponible?"],
  ["Dr. Andrés S.", "¿Desde cuándo se descarga la constancia?"],
];

function LiveQuestions() {
  const t = useT();
  const [qs, setQs] = useState<Array<[string, string]>>([]);
  const [v, setV] = useState("");
  const ask = (e: FormEvent) => {
    e.preventDefault();
    const q = v.trim();
    if (!q) return;
    setQs((x) => [...x, [t("Tú"), q]]);
    setV("");
    toast("Pregunta enviada al moderador");
  };
  return (
    <aside className="lr-side">
      <b>{t("Preguntas al ponente")}</b>
      <div className="lr-q" aria-live="polite">
        {SAMPLE_QS.map(([who, q]) => (
          <div key={q}>
            <small>{who}</small>
            {t(q)}
          </div>
        ))}
        {qs.map(([who, q], i) => (
          <div key={i}>
            <small>{who}</small>
            {q}
          </div>
        ))}
      </div>
      <form className="lr-in" onSubmit={ask}>
        <input name="q" value={v} onChange={(e) => setV(e.target.value)} placeholder={t("Escribe tu pregunta")} aria-label={t("Tu pregunta")} required maxLength={300} />
        <button className="btn btn-primary btn-sm" type="submit" aria-label={t("Enviar pregunta")}>
          <Icon name="send" />
        </button>
      </form>
    </aside>
  );
}

/* La descripción se escribe como texto plano: los párrafos van separados por una línea en blanco, las líneas que empiezan
   con "- " o "• " son viñetas y "Etiqueta: valor" resalta la etiqueta. El primer párrafo va como entrada. */
const VINETA = /^\s*[-•*]\s+/;
const ETIQUETA = /^([^:\n]{2,40}):\s+(.+)$/;
function Linea({ texto }: { texto: string }) {
  const m = ETIQUETA.exec(texto);
  return m ? (
    <>
      <strong>{m[1]}:</strong> {m[2]}
    </>
  ) : (
    <>{texto}</>
  );
}
export function Descripcion({ texto }: { texto: string }) {
  const bloques = texto
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  return (
    <div className="wl-desc-cuerpo">
      {bloques.map((b, i) => {
        const lineas = b.split("\n");
        const vinetas = lineas.filter((l) => VINETA.test(l));
        if (vinetas.length && vinetas.length === lineas.length)
          return (
            <ul key={i} className="wl-desc-lista">
              {lineas.map((l, j) => (
                <li key={j}>
                  <Linea texto={l.replace(VINETA, "")} />
                </li>
              ))}
            </ul>
          );
        if (vinetas.length) {
          /* Párrafo con título y viñetas debajo. */
          const ini = lineas.findIndex((l) => VINETA.test(l));
          return (
            <div key={i}>
              <p className={i === 0 ? "wl-desc-lead" : undefined}>{lineas.slice(0, ini).join("\n")}</p>
              <ul className="wl-desc-lista">
                {lineas.slice(ini).map((l, j) => (
                  <li key={j}>
                    <Linea texto={l.replace(VINETA, "")} />
                  </li>
                ))}
              </ul>
            </div>
          );
        }
        return (
          <p key={i} className={i === 0 ? "wl-desc-lead" : undefined}>
            {lineas.length === 1 ? <Linea texto={b} /> : b}
          </p>
        );
      })}
    </div>
  );
}

export function WebinarPage() {
  const t = useT();
  const { lang } = useI18n();
  const { slug = "proximo" } = useParams();
  const { role } = useSession();
  /* GET /api/webinars/proximo es una excepción explícita del contrato (packages/shared/src/api.ts): responde NextWebinar,
     no WebinarSummary. Por eso el resumen se toma siempre del listado público, que incluye "proximo" y los publicados. */
  const list = useApi<WebinarSummary[]>("/api/webinars");
  /* Con webinars en Supabase, "proximo" es un alias: el listado trae la dirección real y aquí se redirige a ella. */
  const aliasSinFila = slug === "proximo" && !!list.data && !list.data.some((x) => x.slug === "proximo");
  const next = useApi<NextWebinar>(aliasSinFila ? "/api/webinars/proximo" : null);
  const me = useWebinarStatus(slug);
  const localReg = !!useStore(webinarRegStore)[slug];
  const forced = useStore(webinarViewStore)[slug];
  const now = useNow(30_000);
  const [busy, setBusy] = useState(false);
  /* Grabación (09/12/2026): cada webinar anterior tiene su página con el video. El video solo se entrega con sesión
     (médico: /api/me/grabaciones; equipo: /api/admin/grabaciones). */
  const grabaciones = useApi<WebinarGrabacion[]>(role ? (role === "admin" ? "/api/admin/grabaciones" : "/api/me/grabaciones") : null);

  const found = list.data?.find((x) => x.slug === slug);
  if (aliasSinFila) {
    if (next.data?.slug) return <Navigate to={`/webinar/${next.data.slug}`} replace />;
    if (next.error) return <NotFound />;
  } else if (list.data && !found) return <NotFound />;
  if (!found)
    return (
      <div className="wrap" style={{ padding: "60px 32px" }}>
        <ApiStatus loading={list.loading} error={list.error} onRetry={list.refetch} />
      </div>
    );
  const d = found;
  const titulo = lang === "en" && d.tituloEn ? d.tituloEn : d.titulo;
  const subtitulo = lang === "en" && d.subtituloEn ? d.subtituloEn : d.subtitulo;
  /* Descripción (09/12/2026); en inglés, si falta, la de español. Párrafos separados por línea en blanco. */
  const descripcion = ((lang === "en" && d.descripcionEn ? d.descripcionEn : d.descripcion) ?? "").trim();
  const t0 = Date.parse(d.inicio);
  const real: WebinarView = now < t0 ? "antes" : now < t0 + d.duracion * 60_000 ? "vivo" : "concluido";
  const demo = !esAuthReal();
  /* La vista forzada es solo del demo: con sesión real manda la hora del evento. */
  const vista = demo ? (forced ?? real) : real;
  const st: MyWebinarStatus | undefined = me.data;
  const reg = localReg || !!st?.registrado;
  const att = !!st?.asistio;
  /* La API dice si registra asistencia (demo) o no (sesión real, sin medición todavía). */
  const asistenciaDisponible = st?.asistenciaDisponible ?? demo;
  const logged = hasRole(role, "mvz");
  /* Transmisión fuera del sitio, sin reproductor aquí: Facebook Live (aclaración del 09/12/2026; el registrado ve la liga
     en esta página) o Zoom (08/12/2026; la liga llega por correo). */
  const facebook = d.modo === "facebook";
  const zoom = d.modo === "zoom";
  const externo = facebook || zoom;
  /* Constancia: día siguiente al webinar, 8:00 a.m. del centro de México. */
  const desde = st?.constanciaDesde ? isoToMx(new Date(Date.parse(st.constanciaDesde) - 6 * 3_600_000).toISOString().slice(0, 10)) : null;
  const constanciaPendiente = reg && !st?.constancia && !!st?.constanciaDesde && Date.parse(st.constanciaDesde) > Date.now();
  const grab = vista === "concluido" ? grabaciones.data?.find((g) => g.slug === d.slug) : undefined;

  const setView = (v: WebinarView) => webinarViewStore.set((s) => ({ ...s, [slug]: v }));
  const register = () => {
    if (!hasRole(getSession().role, "mvz")) toast("Inicia sesión para registrarte al webinar");
    requireSession("mvz", async () => {
      setBusy(true);
      const ok = await registerWebinar(slug);
      setBusy(false);
      if (ok) {
        /* La respuesta del registro ya trae el estado: se usa tal cual, sin otra petición ni parpadeo. */
        me.mutate({ ...ok, slug });
        toast(
          vista === "concluido"
            ? "Registro confirmado. Ve la grabación para liberar tu constancia."
            : facebook
              ? "Registro confirmado. Aquí verás la liga de la transmisión en Facebook Live."
              : zoom
                ? "Registro confirmado. La liga de Zoom te llegará a tu correo."
                : "Registro confirmado",
        );
      }
    });
  };
  const attend = async () => {
    setBusy(true);
    try {
      const r = await apiPost<MyWebinarStatus>(`/api/me/webinars/${encodeURIComponent(slug)}/asistencia`);
      toast(r.puntos ? `Asistencia registrada · +${r.puntos} puntos Club MVZ` : "Tu asistencia ya estaba registrada");
      refreshMe();
      me.refetch();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "No pudimos registrar tu asistencia");
    } finally {
      setBusy(false);
    }
  };

  const yt = d.modo === "youtube" ? youtubeId(st?.youtube ?? undefined) : null;
  const player = yt ? (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&mute=1&rel=0`}
      title={t("Transmisión del webinar")}
      allow="autoplay; encrypted-media; picture-in-picture"
      allowFullScreen
      style={{ width: "100%", height: "100%", border: 0, display: "block" }}
    />
  ) : (
    <>
      <div className="kstage">
        <span className="kplate">
          <img src="/img/kiron-logo.png" alt="Kirón" />
        </span>
        <span className="vlabel">{t("En vivo")}</span>
      </div>
      <span className="lr-tag">
        {t(demo ? "Reproductor del sitio · la señal llega desde Zoom por Cloudflare Stream" : "El reproductor de la transmisión todavía no está conectado en esta versión.")}
      </span>
    </>
  );

  /* Registro tardío (23/12/2026): con el webinar concluido y su grabación, el médico que no alcanzó a registrarse lo hace aquí.
     Su constancia se libera al ver el 85 % de la grabación (a velocidad normal), desde el día siguiente al webinar, 8:00 a.m.
     Quien se registró a tiempo la recibe sin medir nada. */
  const medicoConcluido = vista === "concluido" && logged && role !== "admin";
  const tardio = !!st?.tardio;
  const avance = st?.vista ?? null;
  const vistaLista = !!avance?.suficiente;
  const medirVista = !!grab && medicoConcluido && reg && tardio && !st?.constancia && !vistaLista;
  /* Médico sin registro frente a la grabación: se precarga la API de YouTube para medir en cuanto se registre. */
  const prepararVista = !!grab && medicoConcluido && !reg && !!st;
  const descargaConstancia = st?.constancia?.sinDiseno ? (
    <ConstanciaNoDisponible />
  ) : st?.constancia ? (
    <button className="btn btn-primary" type="button" onClick={() => void downloadCertificate(st.constancia!.folio, t, lang)}>
      <Icon name="award" /> {t("Descargar constancia")}
    </button>
  ) : null;

  let body;
  if (grab && medicoConcluido && !reg && st)
    body = (
      <div className="panel wl-box">
        <Icon name="award" />
        <div>
          <h3>{t("¿No alcanzaste a registrarte?")}</h3>
          <p className="sub">{t("Regístrate y ve la grabación: al completar el 85 % recibes la constancia de este webinar en tu panel.")}</p>
          <button className="btn btn-primary" type="button" onClick={register} disabled={busy}>
            <Icon name="award" /> {t(busy ? "Registrando…" : "Registrarme y ver la grabación")}
          </button>
        </div>
      </div>
    );
  else if (medirVista)
    body = (
      <div className="panel wl-box">
        <Icon name="award" />
        <div>
          <h3>{t("Tu constancia")}</h3>
          <p className="sub">{t(`Ve al menos el ${VISTA_MINIMA_WEBINAR} % de la grabación para liberar tu constancia. Llevas ${avance?.porcentaje ?? 0} %.`)}</p>
          <div
            className="progress wl-progreso"
            role="progressbar"
            aria-label={t("Avance de la grabación")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={avance?.porcentaje ?? 0}
          >
            <i style={{ width: `${avance?.porcentaje ?? 0}%` }} />
          </div>
          <p className="sub wl-nota">{t("Adelantar el video o verlo a 1.5x o 2x no cuenta. Puedes pausar y continuar después: tu avance se guarda.")}</p>
        </div>
      </div>
    );
  /* Con la grabación, debajo del video solo va la constancia del registrado (Kirón, 09/12/2026; 23/12/2026). */
  else if (grab && medicoConcluido && (st?.constancia || (constanciaPendiente && desde && (!tardio || vistaLista))))
    body = (
      <div className="panel wl-box">
        <Icon name="award" />
        <div>
          <h3>{t("Tu constancia")}</h3>
          <p className="sub">
            {st?.constancia
              ? t("Gracias por registrarte. Tu constancia ya está en tu panel.")
              : tardio
                ? t(`Ya viste la grabación. Tu constancia estará disponible a partir del ${desde} a las 8:00 a.m., aquí y en tu panel.`)
                : t(`Gracias por registrarte. Tu constancia estará disponible a partir del ${desde} a las 8:00 a.m., aquí y en tu panel.`)}
          </p>
          {descargaConstancia}
        </div>
      </div>
    );
  else if (grab) body = null;
  /* Concluido sin sesión de médico: se pide iniciar sesión para ver la grabación, no el aviso de la transmisión. */
  else if (vista === "concluido" && !logged && role !== "admin")
    body = (
      <div className="panel wl-box">
        <Icon name="lock" />
        <div>
          <h3>{t("Grabación disponible con sesión iniciada")}</h3>
          <p className="sub">{t("Inicia sesión o crea tu cuenta para ver la grabación de este webinar.")}</p>
          <button className="btn btn-primary" type="button" onClick={() => requireSession("mvz", () => undefined)}>
            <Icon name="user" /> {t("Iniciar sesión")}
          </button>
        </div>
      </div>
    );
  else if (vista === "concluido" && grabaciones.loading && !grabaciones.data)
    body = <ApiStatus loading error={null} />;
  else if (!logged || role === "admin")
    body =
      role === "admin" ? (
        <div className="panel wl-box">
          <Icon name="shield-check" />
          <div>
            <h3>{t("Vista del equipo Kirón")}</h3>
            <p className="sub">{t("El registro, la sala en vivo y la asistencia son para médicos. Inicia sesión como médico para probarlos.")}</p>
          </div>
        </div>
      ) : (
        <div className="panel wl-box">
          <Icon name="lock" />
          <div>
            <h3>{t(externo ? "Webinar exclusivo para médicos veterinarios" : "Transmisión exclusiva para médicos veterinarios")}</h3>
            <p className="sub">
              {t(
                facebook
                  ? "Inicia sesión o crea tu cuenta para registrarte. Con tu registro verás aquí la liga de la transmisión en Facebook Live y podrás descargar tu constancia."
                  : zoom
                    ? "Inicia sesión o crea tu cuenta para registrarte. La liga de Zoom te llegará a tu correo."
                    : "Inicia sesión o crea tu cuenta y regístrate al webinar para ver la transmisión aquí, sin instalar Zoom.",
              )}
            </p>
            <button className="btn btn-primary" type="button" onClick={register}>
              <Icon name="calendar" /> {t("Registrarme al webinar")}
            </button>
          </div>
        </div>
      );
  else if (!st && me.loading)
    body = <ApiStatus loading error={null} />;
  else if (externo && !reg && vista !== "concluido")
    body = (
      <div className="panel wl-box">
        <Icon name="calendar" />
        <div>
          <h3>{t("Regístrate al webinar")}</h3>
          <p className="sub">
            {t(
              facebook
                ? "La transmisión es en vivo por Facebook Live. Con tu registro verás aquí la liga y, desde el día siguiente a las 8:00 a.m., podrás descargar tu constancia."
                : "El webinar es en Zoom. Con tu registro, la liga para entrar te llegará a tu correo.",
            )}
          </p>
          <button className="btn btn-primary" type="button" onClick={register} disabled={busy}>
            <Icon name="calendar" /> {t("Registrarme")}
          </button>
        </div>
      </div>
    );
  else if (externo && reg && vista !== "concluido")
    body = (
      <div className="wl-wait">
        <div>
          <span className="eyebrow light">{t("Ya estás registrado")}</span>
          {vista === "antes" ? (
            <h3>{t("Tu lugar está apartado")}</h3>
          ) : (
            <h3>{t(facebook ? "El webinar está en vivo en Facebook" : "El webinar está en vivo en Zoom")}</h3>
          )}
          <p>
            {t(
              facebook
                ? "La transmisión es en vivo por Facebook Live. Tu constancia estará en tu panel desde el día siguiente a las 8:00 a.m."
                : "Entra con la liga de Zoom que te llegará a tu correo. Si no la encuentras, revisa tu carpeta de correo no deseado.",
            )}
          </p>
          <div className="hc-ctas">
            {facebook && st?.transmision ? (
              <a
                className="btn btn-accent"
                href={st.transmision}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void apiPost(`/me/webinars/${encodeURIComponent(slug)}/transmision`).catch(() => {})}
              >
                <Icon name="circle-play" /> {t("Ver la transmisión en Facebook")}
              </a>
            ) : null}
          </div>
        </div>
      </div>
    );
  else if (externo)
    body = (
      <div className="panel wl-box">
        <Icon name="info" />
        <div>
          <h3>{t("Este webinar ya concluyó")}</h3>
          <p className="sub">
            {st?.constancia
              ? t("Gracias por registrarte. Tu constancia ya está en tu panel. Cuando se suba la grabación, la encontrarás en Grabaciones de la Academia.")
              : constanciaPendiente && desde
                ? t(`Gracias por registrarte. Tu constancia estará disponible a partir del ${desde} a las 8:00 a.m., aquí y en tu panel.`)
                : t("Cuando se suba la grabación, la encontrarás en Grabaciones de la Academia con tu sesión de médico.")}
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {descargaConstancia}
            <Link className="btn btn-ghost" to="/academia/webinars/anteriores">
              {t("Ver grabaciones")}
            </Link>
          </div>
        </div>
      </div>
    );
  else if (!reg && vista !== "concluido")
    body = (
      <div className="panel wl-box">
        <Icon name="calendar" />
        <div>
          <h3>{t("Regístrate para ver la transmisión")}</h3>
          <p className="sub">{t("Con tu registro, el día del evento esta página muestra el reproductor y tu asistencia se cuenta sola.")}</p>
          <button className="btn btn-primary" type="button" onClick={register} disabled={busy}>
            <Icon name="calendar" /> {t("Registrarme")}
          </button>
        </div>
      </div>
    );
  else if (!reg)
    body = (
      <div className="panel wl-box">
        <Icon name="info" />
        <div>
          <h3>{t("Este webinar ya concluyó")}</h3>
          <p className="sub">{t("La grabación está disponible para quienes se registraron. Revisa los próximos webinars en Academia.")}</p>
          <Link className="btn btn-ghost" to="/academia?tab=webinars">
            {t("Ver webinars")}
          </Link>
        </div>
      </div>
    );
  else if (vista === "antes")
    body = (
      <div className="wl-wait">
        <div>
          <span className="eyebrow light">{t("Ya estás registrado")}</span>
          <h3>{t("La transmisión empieza en")}</h3>
          <Countdown target={t0} />
          <p>{t("El reproductor aparece en esta página a la hora del evento.")}</p>
        </div>
      </div>
    );
  else if (vista === "vivo")
    body = (
      <div className="live-room wl-room" data-lenis-prevent="">
        <div className="lr-top">
          <span className="lr-live">
            <i /> {t("EN VIVO")}
          </span>
          <b>{titulo}</b>
          <span className="lr-sp">
            {d.grado} {d.ponente}
          </span>
        </div>
        <div className="lr-main">
          <div className="lr-stage">
            {player}
            {demo ? (
              <span className="lr-count">
                <Icon name="users" /> {t("342 conectados")}
              </span>
            ) : null}
          </div>
          {demo ? <LiveQuestions /> : null}
        </div>
        <div className="lr-foot" role="status">
          <Icon name={att || asistenciaDisponible ? "circle-check" : "info"} />{" "}
          {att ? (
            <span>{t("Tu asistencia quedó registrada · +50 puntos Club MVZ")}</span>
          ) : !asistenciaDisponible ? (
            <span>{t(ASISTENCIA_SIN_MEDICION)}</span>
          ) : (
            <>
              <span>{t("Tu asistencia se mide cada minuto mientras esta página está abierta.")}</span>
              <button className="btn btn-accent btn-sm" type="button" style={{ marginLeft: "auto" }} onClick={() => void attend()} disabled={busy}>
                {t(`Simular ${d.umbral} minutos vistos`)}
              </button>
            </>
          )}
        </div>
      </div>
    );
  else
    body = (
      <div className="two" style={{ marginTop: 0 }}>
        {demo ? (
          <div className="player" style={{ minHeight: 260 }}>
            <span className="ptitle">{t("Grabación · ejemplo")}</span>
            <button className="playbtn" type="button" aria-label={t("Reproducir grabación")} onClick={() => toast("En el sitio real se reproduce la grabación que guarda Cloudflare Stream")}>
              <Icon name="play" />
            </button>
          </div>
        ) : null}
        <div className="panel">
          <h3>{t(att ? "Asististe a este webinar" : demo ? "Grabación disponible" : "Este webinar ya concluyó")}</h3>
          <p className="sub">
            {t(
              att
                ? "Tu constancia ya está en tu panel, con folio y QR."
                : asistenciaDisponible
                  ? "No alcanzaste los minutos en vivo para la constancia; puedes ver la grabación cuando quieras."
                  : ASISTENCIA_SIN_MEDICION,
            )}
          </p>
          {att && st?.constancia?.sinDiseno ? (
            <ConstanciaNoDisponible />
          ) : att && st?.constancia ? (
            <button className="btn btn-primary btn-sm" type="button" onClick={() => void downloadCertificate(st.constancia!.folio, t, lang)}>
              <Icon name="award" /> {t("Descargar constancia")}
            </button>
          ) : null}
        </div>
      </div>
    );

  return (
    <>
      {demo ? (
        <div className="wl-demo" role="group" aria-label={t("Vista del demo")}>
          <span>{t("Vista del demo")}</span>
          {VIEWS.map(([v, label]) => (
            <button key={v} type="button" className={vista === v ? "on" : undefined} aria-pressed={vista === v} onClick={() => setView(v)}>
              {t(label)}
            </button>
          ))}
        </div>
      ) : null}
      {/* Rediseño de la landing (09/12/2026): encabezado con flyer y datos clave; abajo, la descripción y una barra
          lateral fija con el registro (o el estado del médico) y los detalles del evento. */}
      <section className="wl-hero">
        <div className="wrap">
          <nav className="wl-migas" aria-label={t("Ruta de navegación")}>
            <Link to="/academia">{t("Academia")}</Link>
            <Icon name="chevron-right" />
            <Link to="/academia/webinars/proximos">{t("Webinars")}</Link>
            <Icon name="chevron-right" />
            <span aria-current="page">{titulo}</span>
          </nav>
          {/* Una sola columna (09/12/2026): título, flyer grande y, debajo, ponente, datos y cuenta regresiva. */}
          <div className="wl-cabeza">
            <span className={vista === "vivo" ? "badge wl-badge-vivo" : vista === "concluido" ? "badge badge-soft" : "badge badge-new"}>
              {vista === "vivo" ? <i className="wl-punto" aria-hidden="true" /> : null}
              {t(vista === "vivo" ? "En vivo ahora" : grab ? "Grabación" : vista === "concluido" ? "Webinar concluido" : "Webinar en vivo · gratuito")}
            </span>
            <h1 className="wl-titulo">{titulo}</h1>
            {subtitulo ? <p className="wl-sub">{subtitulo}</p> : null}
          </div>
          <div className={grab ? "wl-media wl-media-video" : "wl-media"}>
            {grab ? (
              <VideoMedido
                slug={d.slug}
                video={grab.video}
                titulo={titulo}
                medir={medirVista}
                preparar={prepararVista}
                onAvance={(r) => me.mutate({ ...r, slug: d.slug })}
              />
            ) : d.flyer ? (
              <img className="wl-flyer" src={d.flyer} alt={t("Flyer del webinar")} />
            ) : (
              <div className="wl-flyer wl-noflyer" aria-hidden="true">
                <Icon name="video" />
              </div>
            )}
            {externo && vista === "antes" ? (
              <div className="wl-cuenta">
                <span>{t("Empieza en")}</span>
                <Countdown target={t0} />
              </div>
            ) : null}
          </div>
          <div className="wl-barra">
            <div className="wl-ponente">
              <span className="wl-avatar" aria-hidden="true">
                <Icon name="user" />
              </span>
              <div>
                <small>{t("Impartido por")}</small>
                <b>
                  {d.grado} {d.ponente}
                </b>
              </div>
            </div>
            <dl className="wl-datos">
              <div>
                <dt>
                  <Icon name="calendar" /> {t("Fecha")}
                </dt>
                <dd>{d.fecha}</dd>
              </div>
              <div>
                <dt>
                  <Icon name="clock" /> {t("Hora")}
                </dt>
                <dd>
                  {d.hora} <small>{t("CDMX")}</small>
                </dd>
              </div>
              <div>
                <dt>
                  <Icon name="timer" /> {t("Duración")}
                </dt>
                <dd>{d.duracion} min</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>
      {/* Webinar concluido (09/12/2026): sin "Acerca del webinar" ni "Detalles del evento"; solo la grabación o el acceso. */}
      {vista === "concluido" ? (
        body ? (
        <section className="sec wl-cuerpo-sec">
          <div className="wrap">
            <div className="wl-ancho">{body}</div>
          </div>
        </section>
        ) : null
      ) : (
        <section className="sec wl-cuerpo-sec">
          <div className="wrap">
            {vista === "vivo" && !externo && logged && role !== "admin" && reg ? <div className="wl-ancho">{body}</div> : null}
            <div className="wl-cuerpo">
              <div className="wl-principal">
                <div className="wl-desc">
                  <h2>{t("Acerca del webinar")}</h2>
                  <Descripcion texto={descripcion || t("Webinar gratuito, exclusivo para profesionales de la salud animal.")} />
                </div>
              </div>
              <aside className="wl-lado">
                {vista === "vivo" && !externo && logged && role !== "admin" && reg ? null : <div className="wl-accion">{body}</div>}
                <div className="wl-detalles">
                  <h3>{t("Detalles del evento")}</h3>
                  <table className="wl-tz">
                    <tbody>
                      {webinarTimeZones({ startsAt: d.inicio }).map(([h, where]) => (
                        <tr key={where}>
                          <th>{h}</th>
                          <td>{t(where)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </aside>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
