/* /panel/* del médico (panelShell(), panel(), misCursos(), misConstancias() y clubView() del demo).
   Todo sale de la API: /api/me/cursos, /api/me/constancias, /api/me/puntos, /api/club/* y /api/webinars (carrusel de próximos).
   Con VITE_AUTH_MODE=supabase el nombre sale de la sesión real y existe /panel/perfil (MiPerfil.tsx); en demo, el
   médico de ejemplo y /panel/perfil cae en Inicio, como cualquier subruta desconocida. */
import { useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import {
  DEMO_USER,
  isoToMx,
  todayIso,
  type CertificateSummary,
  type ClubReward,
  type ClubRule,
  type ExamState,
  type MyCoursesResponse,
  type PointsBalance,
  type RedeemResult,
} from "@kiron/shared";
import { ApiStatus, Avatar, ICONS, Icon, type IconName } from "../../components";
import { useI18n, useT } from "../../i18n";
import { ApiError, apiPost, useApi } from "../../lib/api";
import { cx } from "../../lib/cx";
import { esAuthReal } from "../../lib/authMode";
import { iniciales, useCuenta } from "../../state/cuenta";
import { closeModal, openModal } from "../../state/modal";
import { session, useSession } from "../../state/session";
import { toast } from "../../state/toasts";
import { SAMPLE_FOLIO } from "../../app/links";
import { downloadCertificate } from "../academia/print";
import { WebinarCarousel } from "../webinars/Carrusel";
import { CursosCarrusel } from "./CursosCarrusel";
import { confirmarCerrarSesion } from "../auth/salir";
import { AvisoDatos } from "./AvisoDatos";
import { MiPerfil } from "./MiPerfil";
import { refreshMe } from "./useMe";

type Tab = "" | "cursos" | "constancias" | "club" | "perfil";
const TABS: Array<[Tab, IconName, string]> = [
  ["", "layout-dashboard", "Inicio"],
  ["cursos", "graduation-cap", "Mis cursos"],
  ["constancias", "award", "Certificados"],
  ["club", "gift", "Club"],
];
/* Solo con sesión real. */
const TAB_PERFIL: [Tab, IconName, string] = ["perfil", "user", "Mi perfil"];

const fmt = (n: number) => n.toLocaleString("es-MX");
const firstName = DEMO_USER.name.replace("Laura ", "");

/* Quién aparece en el panel: el médico de ejemplo (demo) o la cuenta de la sesión real. Ya traducido: el nombre de una
   persona nunca pasa por t(). */
function useQuien(): { nombre: string; iniciales: string; foto: string | null; nota: string; saludo: string } {
  const t = useT();
  const cuenta = useCuenta();
  if (!esAuthReal()) return { nombre: DEMO_USER.name, iniciales: DEMO_USER.initials, foto: null, nota: t("Cédula verificada"), saludo: firstName };
  return {
    nombre: cuenta.nombre ?? t("Mi cuenta"),
    iniciales: iniciales(cuenta.nombre) ?? "MV",
    foto: cuenta.foto,
    nota: t(cuenta.perfilCompleto ? "Perfil completo" : "Perfil incompleto"),
    saludo: cuenta.nombre ?? "",
  };
}

function Shell({ tab, children }: { tab: Tab; children: ReactNode }) {
  const t = useT();
  const quien = useQuien();
  const tabs = esAuthReal() ? [...TABS, TAB_PERFIL] : TABS;
  /* Administrador en modo médico: puede volver a su panel. */
  const admin = useSession().comoMedico;
  return (
    <div className="app pnl">
      <nav className="side" aria-label={t("Mi panel")}>
        <div className="who">
          <Avatar foto={quien.foto} iniciales={quien.iniciales} />
          <div>
            <b>{quien.nombre}</b>
            <small>
              <Icon name="badge-check" /> {quien.nota}
            </small>
          </div>
        </div>
        {tabs.map(([k, ic, label]) => (
          <Link key={k} to={k ? `/panel/${k}` : "/panel"} className={tab === k ? "on" : undefined} aria-current={tab === k ? "page" : undefined}>
            <Icon name={ic} />
            <span>{t(label)}</span>
          </Link>
        ))}
        <div className="bottom hide-m">
          {admin ? (
            <button type="button" className="side-btn" onClick={() => session.volverAAdmin()}>
              <Icon name="shield-check" />
              <span>{t("Panel de administrador")}</span>
            </button>
          ) : null}
          <Link to="/academia">
            <Icon name="book-open" />
            <span>{t("Academia")}</span>
          </Link>
          <button className="side-btn" type="button" onClick={() => confirmarCerrarSesion()}>
            <Icon name="log-out" />
            <span>{t("Salir")}</span>
          </button>
        </div>
      </nav>
      <main className="main page-enter" id="main">
        {esAuthReal() && tab !== "perfil" ? <AvisoDatos /> : null}
        <div className="pnl-in">{children}</div>
      </main>
    </div>
  );
}

export function PanelPage() {
  const params = useParams();
  const raw = (params["*"] ?? "").replace(/\/$/, "");
  const tab: Tab = raw === "cursos" || raw === "constancias" || raw === "club" || (raw === "perfil" && esAuthReal()) ? raw : "";
  return (
    <Shell tab={tab}>
      {tab === "cursos" ? <MisCursos /> : tab === "constancias" ? <MisConstancias /> : tab === "club" ? <Club /> : tab === "perfil" ? <MiPerfil /> : <Inicio />}
    </Shell>
  );
}

/* ---------------- Barra superior: Mis certificados arriba a la izquierda (10/12/2026) ---------------- */

function BarraPanel({ certificados }: { certificados?: number }) {
  const t = useT();
  return (
    <div className="pn-barra">
      <Link className="btn btn-primary btn-sm" to="/panel/constancias">
        <Icon name="award" /> {t("Mis certificados")}
        {certificados ? <span className="pn-cuenta">{fmt(certificados)}</span> : null}
      </Link>
      <Link className="btn btn-ghost btn-sm" to="/academia">
        <Icon name="book-open" /> {t("Explorar academia")}
      </Link>
    </div>
  );
}

/* Saludo según la hora del centro de México. */
const saludoDeHora = (): string => {
  const h = Number(new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
};

/* ---------------- Inicio ---------------- */

function Inicio() {
  const t = useT();
  const { lang } = useI18n();
  const { saludo } = useQuien();
  const cursos = useApi<MyCoursesResponse>("/api/me/cursos");
  const certs = useApi<CertificateSummary[]>("/api/me/constancias");
  const active = (cursos.data?.cursos ?? []).filter((c) => !c.constancia);
  const err = cursos.error ?? certs.error;
  const recientes = (certs.data ?? []).slice(0, 4);
  return (
    <>
      <BarraPanel certificados={certs.data?.length} />
      <div className="main-head">
        <div>
          <h1>
            {t(saludoDeHora())}
            {saludo ? `, ${saludo}` : ""}
          </h1>
          <p>{t(esAuthReal() ? "Tus cursos, tus certificados y los próximos webinars" : "Tus cursos, tus certificados y los próximos webinars · datos de ejemplo")}</p>
        </div>
      </div>
      {err ? <ApiStatus loading={false} error={err} onRetry={() => (cursos.refetch(), certs.refetch())} /> : null}
      {/* Sin tarjetas de puntos ni de canje (10/12/2026): el Club sigue en su sección. */}
      <div className="dash pn-dash">
        <Link className="qa prime rv" to="/panel/cursos">
          <span className="qi">
            <Icon name="graduation-cap" />
          </span>
          <span className="qa-txt">
            <b>{cursos.data ? t(`${active.length} cursos en curso`) : "—"}</b>
            <small>{t("Continúa donde te quedaste")}</small>
          </span>
          <Icon name="arrow-right" className="qa-go" />
        </Link>
        <Link className="qa rv" to="/panel/constancias">
          <span className="qi">
            <Icon name="award" />
          </span>
          <span className="qa-txt">
            <b>{certs.data ? t(`${certs.data.length} certificados`) : "—"}</b>
            <small>{t("Descárgalos o compártelos")}</small>
          </span>
          <Icon name="arrow-right" className="qa-go" />
        </Link>
      </div>
      <div className="pn-cols">
        <div className="panel rv">
          <div className="pn-panel-head">
            <div>
              <h3>{t("Continúa aprendiendo")}</h3>
              <p className="sub">{t("Toca un curso para retomarlo")}</p>
            </div>
            <Link className="link-arrow" to="/panel/cursos">
              {t("Mis cursos")} <Icon name="arrow-right" />
            </Link>
          </div>
          <ApiStatus loading={cursos.loading && !cursos.data} error={null} />
          {cursos.data && !active.length ? (
            <p className="pn-vacio">
              {t("No tienes cursos en curso.")} <Link to="/academia">{t("Explora la academia")}</Link>.
            </p>
          ) : null}
          {active.map((c) => (
            <Link key={c.course.slug} className="list-row pn-curso" to={`/academia/curso/${c.course.slug}`}>
              <span className="lr-ico">
                <Icon name="book-open" />
              </span>
              <div>
                <b>{c.course.title}</b>
                <div className="progress" role="progressbar" aria-label={t("Avance")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={c.pct}>
                  <i style={{ width: `${c.pct}%` }} />
                </div>
                <small>{t(`${c.pct}% completado`)}</small>
              </div>
              <span className="end">
                <span className="link-arrow">
                  <span className="pn-lbl">{t("Continuar")}</span> <Icon name="arrow-right" />
                </span>
              </span>
            </Link>
          ))}
        </div>
        <div className="panel rv">
          <div className="pn-panel-head">
            <div>
              <h3>{t("Certificados recientes")}</h3>
              <p className="sub">{t("De cursos, diplomados y webinars")}</p>
            </div>
            <Link className="link-arrow" to="/panel/constancias">
              {t("Ver todos")} <Icon name="arrow-right" />
            </Link>
          </div>
          <ApiStatus loading={certs.loading && !certs.data} error={null} />
          {certs.data && !recientes.length ? <p className="pn-vacio">{t("Todavía no tienes certificados.")}</p> : null}
          {recientes.map((c) => (
            <div className="list-row" key={c.folio}>
              <span className="lr-ico">
                <Icon name={c.tipo === "webinar" ? "video" : "award"} />
              </span>
              <div>
                <b>{c.titulo}</b>
                <small>
                  {t(KIND[c.tipo])} · {c.fecha}
                </small>
              </div>
              <span className="end">
                <button className="btn btn-ghost btn-sm pn-pdf" type="button" onClick={() => void downloadCertificate(c.folio, t, lang)} aria-label={`${t("Descargar PDF")} ${c.folio}`}>
                  <Icon name="download" /> <span className="pn-lbl">PDF</span>
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="pn-webinars">
        <WebinarCarousel />
      </div>
    </>
  );
}

/* ---------------- Mis cursos ---------------- */

const EXAM_STATE: Record<ExamState, [string, string]> = {
  aprobado: ["Aprobado", "st-ok"],
  sin_intentos: ["Sin intentos", "st-rev"],
  disponible: ["Disponible", "st-rev"],
  en_curso: ["En curso", "st-rev"],
  programado: ["Programado", "st-draft"],
  bloqueado: ["Bloqueado", "st-draft"],
};

type FiltroCursos = "curso" | "terminados" | "todos";

function MisCursos() {
  const t = useT();
  const r = useApi<MyCoursesResponse>("/api/me/cursos");
  const certs = useApi<CertificateSummary[]>("/api/me/constancias");
  const cursos = r.data?.cursos ?? [];
  const pend = r.data?.solicitudes ?? [];
  const titles = useApi<{ slug: string; title: string }[]>(pend.length ? "/api/cursos" : null).data;
  const titleOf = (s: string) => titles?.find((c) => c.slug === s)?.title ?? s;
  const enCurso = cursos.filter((c) => !c.constancia);
  const terminados = cursos.filter((c) => c.constancia);
  const [filtro, setFiltro] = useState<FiltroCursos>("todos");
  const visibles = filtro === "curso" ? enCurso : filtro === "terminados" ? terminados : cursos;
  const FILTROS: Array<[FiltroCursos, string, number]> = [
    ["todos", "Todos", cursos.length],
    ["curso", "En curso", enCurso.length],
    ["terminados", "Terminados", terminados.length],
  ];
  return (
    <>
      <BarraPanel certificados={certs.data?.length} />
      <div className="main-head">
        <div>
          <h1>{t("Mis cursos")}</h1>
          <p>{t(esAuthReal() ? "Tu avance se guarda en cualquier dispositivo" : "Tu avance se guarda en cualquier dispositivo · datos de ejemplo")}</p>
        </div>
      </div>
      <ApiStatus loading={r.loading && !r.data} error={r.error} onRetry={r.refetch} />
      {pend.length ? (
        <div className="panel pn-solicitudes">
          <h3>{t("Solicitudes de inscripción")}</h3>
          <p className="sub">{t("El equipo de Academia las revisa y te avisa por correo")}</p>
          {pend.map((e) => (
            <div className="list-row" key={e.id}>
              <span className="lr-ico">
                <Icon name="clock" />
              </span>
              <div>
                <b>{titleOf(e.s)}</b>
                <small>
                  {t("Enviada el")} {e.f}
                </small>
              </div>
              <span className="end">
                <span className="state st-rev">{t("Pendiente")}</span>
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {r.data && !cursos.length ? (
        <p className="pn-vacio">
          {t("Todavía no tienes cursos.")} <Link to="/academia">{t("Explora la academia")}</Link>.
        </p>
      ) : null}
      {cursos.length ? (
        <div className="pn-pildoras" role="group" aria-label={t("Filtrar cursos")}>
          {FILTROS.map(([k, label, n]) => (
            <button key={k} type="button" className={cx("chip-t", filtro === k && "on")} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
              {t(label)} <b>{n}</b>
            </button>
          ))}
        </div>
      ) : null}
      <CursosCarrusel reinicio={`${filtro}:${visibles.length}`}>
        {visibles.map((c) => {
          const [label, cls] = EXAM_STATE[c.examen];
          return (
            <Link key={c.course.slug} className="ccard" to={`/academia/curso/${c.course.slug}`}>
              <div className={`ccover tone-${c.course.tone}`}>
                <div className="cbg" />
                <Icon name="heart-pulse" className="cico" />
                {c.course.img ? <img className="cimg" src={c.course.img} alt="" loading="lazy" onError={(e) => e.currentTarget.remove()} /> : null}
                <span className="ccat">{c.course.cat}</span>
              </div>
              <div className="cbody">
                <h3>{c.course.title}</h3>
                <div className="progress" role="progressbar" aria-label={t("Avance")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={c.pct}>
                  <i style={{ width: `${c.pct}%` }} />
                </div>
                <div className="pn-meta">
                  <small>{t(`${c.pct}% completado`)}</small>
                  <span className={cx("state", cls)}>{t(label)}</span>
                </div>
                {c.constancia ? (
                  <span className="badge badge-ok" style={{ alignSelf: "flex-start" }}>
                    <Icon name="award" /> {t("Certificado emitido")}
                  </span>
                ) : (
                  <span className="link-arrow" style={{ fontSize: 14 }}>
                    {t("Continuar")} <Icon name="arrow-right" />
                  </span>
                )}
              </div>
            </Link>
          );
        })}
      </CursosCarrusel>
      {cursos.length ? (
        <>
          <h2 className="pn-sec-t">{t("Calificaciones e intentos")}</h2>
          <p className="pn-sec-sub">
            {t(
              "Ves la calificación final del examen de cada curso. El certificado se emite solo con todas las lecciones terminadas y el examen final aprobado.",
            )}
          </p>
          <div className="tbl-wrap pn-tbl">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col">{t("Curso")}</th>
                  <th scope="col">{t("Lecciones")}</th>
                  <th scope="col">{t("Intentos del examen")}</th>
                  <th scope="col">{t("Calificación final")}</th>
                  <th scope="col">{t("Examen final")}</th>
                </tr>
              </thead>
              <tbody>
                {cursos.map((c) => {
                  const [label, cls] = EXAM_STATE[c.examen];
                  return (
                    <tr key={c.course.slug}>
                      <td className="pn-td-t">
                        <b>{c.course.title}</b>
                      </td>
                      <td className="nowrap" data-label={t("Lecciones")}>
                        {t(`${c.hechas} de ${c.total}`)}
                      </td>
                      <td data-label={t("Intentos del examen")}>
                        {c.intentosMax === null ? t(`${c.intentosUsados} · sin límite`) : t(`${c.intentosUsados} de ${c.intentosMax}`)}
                      </td>
                      <td data-label={t("Calificación final")}>{c.notaFinal !== null ? c.notaFinal.toFixed(1) : "—"}</td>
                      <td data-label={t("Examen final")}>
                        <span className={cx("state", cls)}>{t(label)}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </>
  );
}

/* ---------------- Constancias ---------------- */

const KIND = { curso: "Curso", diplomado: "Diplomado", webinar: "Webinar" } as const;
type GrupoCert = "webinars" | "cursos";

/* Dos píldoras: Webinars y Cursos (10/12/2026). Se abre en la que tiene certificados, primero webinars; ?tipo= la fija. */
function MisConstancias() {
  const t = useT();
  const { lang } = useI18n();
  const [params, setParams] = useSearchParams();
  const r = useApi<CertificateSummary[]>("/api/me/constancias");
  const webinars = r.data?.filter((c) => c.tipo === "webinar") ?? [];
  const cursos = r.data?.filter((c) => c.tipo !== "webinar") ?? [];
  const pedido = params.get("tipo");
  const grupo: GrupoCert = pedido === "cursos" || pedido === "webinars" ? pedido : !webinars.length && cursos.length ? "cursos" : "webinars";
  const lista = grupo === "webinars" ? webinars : cursos;
  const PILDORAS: Array<[GrupoCert, IconName, string, number]> = [
    ["webinars", "video", "Webinars", webinars.length],
    ["cursos", "graduation-cap", "Cursos", cursos.length],
  ];
  return (
    <>
      <div className="main-head">
        <div>
          <h1>{t("Mis certificados")}</h1>
          <p>{t(esAuthReal() ? "De cursos, diplomados y webinars" : "De cursos, diplomados y webinars · datos de ejemplo")}</p>
        </div>
        <Link className="btn btn-ghost" to={`/verificar/${SAMPLE_FOLIO}`}>
          <Icon name="qr-code" /> {t("Verificar un certificado")}
        </Link>
      </div>
      <ApiStatus loading={r.loading && !r.data} error={r.error} onRetry={r.refetch} />
      {r.data ? (
        <>
          <div className="pn-pildoras" role="tablist" aria-label={t("Tipo de certificado")}>
            {PILDORAS.map(([k, ic, label, n]) => (
              <button key={k} type="button" role="tab" aria-selected={grupo === k} className={cx("chip-t", grupo === k && "on")} onClick={() => setParams({ tipo: k }, { replace: true })}>
                <Icon name={ic} /> {t(label)} <b>{n}</b>
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={t(grupo === "webinars" ? "Webinars" : "Cursos")}>
            {lista.length ? (
              <div className="tbl-wrap pn-tbl">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th scope="col">{t(grupo === "webinars" ? "Webinar" : "Curso o diplomado")}</th>
                      {grupo === "cursos" ? <th scope="col">{t("Tipo")}</th> : null}
                      <th scope="col">{t("Fecha")}</th>
                      <th scope="col">{t("Folio")}</th>
                      <th scope="col">
                        <span className="sr">{t("Descargar")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((c) => (
                      <tr key={c.folio}>
                        <td className="pn-td-t">{c.titulo}</td>
                        {grupo === "cursos" ? <td data-label={t("Tipo")}>{t(KIND[c.tipo])}</td> : null}
                        <td className="nowrap" data-label={t("Fecha")}>
                          {c.fecha}
                        </td>
                        <td className="nowrap" data-label={t("Folio")}>
                          <Link to={`/verificar/${c.folio}`}>{c.folio}</Link>
                        </td>
                        <td className="nowrap pn-td-acc">
                          <button className="btn btn-ghost btn-sm" type="button" onClick={() => void downloadCertificate(c.folio, t, lang)} aria-label={`${t("Descargar PDF")} ${c.folio}`}>
                            <Icon name="download" /> PDF
                          </button>
                          {/* Versión vertical, si el curso o webinar la tiene (10/12/2026). */}
                          {c.vertical ? (
                            <>
                              {" "}
                              <button
                                className="btn btn-ghost btn-sm"
                                type="button"
                                onClick={() => void downloadCertificate(c.folio, t, lang, undefined, "vertical")}
                                aria-label={`${t("Descargar PDF vertical")} ${c.folio}`}
                              >
                                <Icon name="rectangle-vertical" /> {t("Vertical")}
                              </button>
                            </>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="pn-vacio">
                {t(
                  grupo === "webinars"
                    ? "Todavía no tienes constancias de webinars. Te llega al día siguiente de cada webinar al que te registres."
                    : "Todavía no tienes certificados de cursos o diplomados.",
                )}
              </p>
            )}
          </div>
        </>
      ) : null}
      <p className="pn-nota">{t("Los certificados anteriores conservan su folio y su enlace de verificación original.")}</p>
    </>
  );
}

/* ---------------- Club MVZ ---------------- */

const RULE_ICON: Record<ClubRule["id"], IconName> = { cedula: "badge-check", webinar: "video", curso: "award", leccion: "book-open" };

function RedeemConfirm({ r, saldo, onDone }: { r: ClubReward; saldo: number; onDone: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const res = await apiPost<RedeemResult>("/api/me/canjes", { premio: r.id });
      closeModal();
      toast(res.inscripcion ? "Canje confirmado · el curso ya está en Mis cursos" : "Canje confirmado");
      refreshMe();
      onDone();
    } catch (e) {
      setBusy(false);
      toast(e instanceof ApiError ? e.message : "No pudimos hacer el canje");
    }
  };
  return (
    <div className="modal-b">
      <p>
        {t("Vas a canjear")} <b>{r.nombre}</b> {t("por")} <b>{t(`${fmt(r.puntos)} puntos`)}</b>. {t(`Te quedarán ${fmt(saldo - r.puntos)}.`)}
      </p>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
        <button className="btn btn-ghost" type="button" onClick={closeModal}>
          {t("Cancelar")}
        </button>
        <button className="btn btn-primary" type="button" onClick={go} disabled={busy}>
          {t("Canjear")}
        </button>
      </div>
    </div>
  );
}

function InvoiceInfo() {
  const t = useT();
  return (
    <div className="modal-b">
      <div className="notice warn" style={{ marginBottom: 16 }}>
        <Icon name="info" />
        <span>
          {t(
            "Función en evaluación con Kirón. Así funcionaría: subes la factura de tu distribuidor y el sistema lee el producto para sumarte los puntos de la promoción.",
          )}
        </span>
      </div>
      <p style={{ fontSize: 13.5, color: "var(--muted)" }}>{t("Todavía no está disponible: no se suben archivos ni se suman puntos en esta versión.")}</p>
      <button className="btn btn-primary btn-block" type="button" style={{ marginTop: 14 }} onClick={closeModal}>
        {t("Entendido")}
      </button>
    </div>
  );
}

function RewardDetailModal({ r, have, isExp }: { r: ClubReward; have: boolean; isExp: boolean }) {
  const t = useT();
  return (
    <div className="modal-b">
      {r.imagen ? (
        <img src={r.imagen} alt="" style={{ width: "100%", maxHeight: 220, objectFit: "cover", borderRadius: 12, marginBottom: 14, border: "1px solid var(--border)" }} />
      ) : null}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <span className="badge badge-soft">{t(`${fmt(r.puntos)} puntos`)}</span>
        {have ? (
          <span className="badge badge-ok">
            <Icon name="check" /> {t("Canjeado")}
          </span>
        ) : null}
        {r.venceEl ? (
          <span className={cx("badge", isExp ? "badge-warn" : "badge-soft")}>
            {isExp ? t("Vencido") : `${t("Vence")} ${isoToMx(r.venceEl)}`}
          </span>
        ) : null}
      </div>
      <h3 style={{ margin: "0 0 8px", fontSize: 20 }}>{r.nombre}</h3>
      <p style={{ margin: "0 0 14px", color: "var(--muted)", fontSize: 14, lineHeight: 1.55 }}>
        {r.descripcion ? r.descripcion : t("Sin descripción adicional.")}
      </p>
      {have ? (
        <p style={{ margin: "0 0 16px", fontSize: 13.5, color: "var(--green-700)", fontWeight: 600 }}>
          {t("Premio canjeado y activo en tu cuenta.")}
        </p>
      ) : null}
      <button className="btn btn-primary btn-block" type="button" onClick={closeModal}>
        {t("Entendido")}
      </button>
    </div>
  );
}

function Club() {
  const t = useT();
  const pts = useApi<PointsBalance>("/api/me/puntos");
  const reglas = useApi<ClubRule[]>("/api/club/reglas");
  const premios = useApi<ClubReward[]>("/api/club/premios");
  const cursos = useApi<MyCoursesResponse>("/api/me/cursos");
  const saldo = pts.data?.saldo ?? 0;
  const mine = new Set((cursos.data?.cursos ?? []).map((c) => c.course.slug));
  const courseSlugOf = (r: ClubReward) => r.cursoSlug || (mine.has(r.id) || r.icono === "graduation-cap" ? r.id : "");
  const got = (r: ClubReward) => {
    const cs = courseSlugOf(r);
    return !!pts.data?.canjeados.includes(r.id) || (!!cs && mine.has(cs));
  };
  const today = todayIso();
  const expired = (r: ClubReward) => !!r.venceEl && r.venceEl < today;
  const visibles = (premios.data ?? []).filter((r) => r.activo !== false || got(r));
  const cheapest = visibles
    .filter((r) => !got(r) && !expired(r))
    .map((r) => r.puntos)
    .sort((a, b) => a - b)
    .find((v) => v > saldo);
  const pctNext = cheapest ? Math.min(100, Math.round((saldo / cheapest) * 100)) : 100;
  const reload = () => {
    pts.refetch();
    cursos.refetch();
    premios.refetch();
  };
  const redeem = (r: ClubReward) => openModal({ title: "Confirmar canje", size: "sm", content: <RedeemConfirm r={r} saldo={saldo} onDone={reload} /> });
  const openDetail = (r: ClubReward, have: boolean, isExp: boolean) =>
    openModal({ title: "Detalle del premio", size: "sm", content: <RewardDetailModal r={r} have={have} isExp={isExp} /> });
  const movs = pts.data?.movimientos ?? [];
  return (
    <>
      <div className="main-head">
        <div>
          <h1>{t("Club MVZ")}</h1>
          <p>{t("Suma puntos y canjéalos por cursos y promociones")}</p>
        </div>
      </div>
      <ApiStatus loading={pts.loading && !pts.data} error={pts.error ?? premios.error ?? reglas.error} onRetry={reload} />
      <div className="pn-club-top">
        <div className="panel pn-saldo">
          <div>
            <span className="badge badge-dark">{t("Saldo")}</span>
            <div className="pn-saldo-n" aria-live="polite">
              {pts.data ? fmt(saldo) : "—"}
            </div>
            <p className="pn-saldo-t">{t("puntos disponibles")}</p>
          </div>
          <div>
            <div className="progress pn-saldo-bar">
              <i style={{ width: `${pctNext}%` }} />
            </div>
            <p className="pn-saldo-next">{cheapest ? t(`${fmt(cheapest - saldo)} para tu próximo canje`) : t("Ya puedes canjear")}</p>
          </div>
        </div>
        <div className="panel">
          <h3>{t("Cómo sumar")}</h3>
          <div className="howgrid">
            {(reglas.data ?? []).map((r) => (
              <div className="rx-field pn-regla" key={r.id}>
                <Icon name={RULE_ICON[r.id]} />
                <div>
                  <b>{t(r.nombre)}</b>
                  <small>{t(r.frecuencia)}</small>
                </div>
                <span className="badge badge-ok">
                  +{r.puntos}
                </span>
              </div>
            ))}
          </div>
          <div className="invoice-box">
            <div>
              <b>{t("Compraste un producto en promoción")}</b>
              <p>{t("Sube tu factura y el sistema identifica el producto para sumarte los puntos.")}</p>
              <span className="badge badge-warn">{t("En evaluación con Kirón")}</span>
            </div>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => openModal({ title: "Sube tu factura", content: <InvoiceInfo /> })}>
              <Icon name="download" /> {t("Subir factura")}
            </button>
          </div>
        </div>
      </div>
      <h2 className="pn-sec-t">{t("Canjes")}</h2>
      {visibles.length ? (
        <div className="grid-p three pn-canjes">
          {visibles.map((r) => {
            const have = got(r);
            const isExp = expired(r);
            const can = !isExp && r.activo !== false && saldo >= r.puntos;
            const courseSlug = courseSlugOf(r);
            const isCourse = !!courseSlug;
            const safeLink = r.enlace && (/^https?:\/\//i.test(r.enlace) || (r.enlace.startsWith("/") && !r.enlace.startsWith("//"))) ? r.enlace : "";
            const viewAction = (primary: boolean) => {
              const cls = cx("btn btn-sm", primary ? "btn-primary" : "btn-ghost");
              if (isCourse)
                return (
                  <Link className={cls} to={`/academia/curso/${encodeURIComponent(courseSlug)}`}>
                    <Icon name="eye" /> {t(primary ? "Ver curso" : "Ver")}
                  </Link>
                );
              if (safeLink)
                return safeLink.startsWith("/") ? (
                  <Link className={cls} to={safeLink}>
                    <Icon name="eye" /> {t("Ver")}
                  </Link>
                ) : (
                  <a className={cls} href={safeLink} target="_blank" rel="noopener noreferrer">
                    <Icon name="external-link" /> {t("Ver")}
                  </a>
                );
              return (
                <button className={cls} type="button" onClick={() => openDetail(r, have, isExp)}>
                  <Icon name="eye" /> {t("Ver")}
                </button>
              );
            };
            return (
              <article className={cx("rw-card", isExp && !have && "is-exp")} key={r.id}>
                <div className="rw-media">
                  {r.imagen ? (
                    <img src={r.imagen} alt="" loading="lazy" />
                  ) : (
                    <span className="rw-ico" aria-hidden="true">
                      <Icon name={(Object.hasOwn(ICONS, r.icono) ? r.icono : "gift") as IconName} />
                    </span>
                  )}
                  <span className="rw-pts-pill">{t(`${fmt(r.puntos)} puntos`)}</span>
                </div>
                <div className="rw-body">
                  <b>{r.nombre}</b>
                  {r.descripcion ? <p>{r.descripcion}</p> : null}
                  {r.venceEl ? (
                    <small className={cx("rw-exp", isExp && "over")}>
                      {isExp ? t("Vencido") : `${t("Vence")} ${isoToMx(r.venceEl)}`}
                    </small>
                  ) : null}
                  <div className="rw-foot">
                    {have ? (
                      <>
                        <span className="badge badge-ok">
                          <Icon name="check" /> {t(isCourse ? "Ya lo tienes" : "Canjeado")}
                        </span>
                        {viewAction(true)}
                      </>
                    ) : (
                      <>
                        {isExp ? (
                          <button className="btn btn-ghost btn-sm" type="button" disabled>
                            {t("Vencido")}
                          </button>
                        ) : can ? (
                          <button className="btn btn-primary btn-sm" type="button" onClick={() => redeem(r)}>
                            {t("Canjear")}
                          </button>
                        ) : (
                          <button className="btn btn-ghost btn-sm" type="button" disabled title={t("Puntos insuficientes")}>
                            {t(`Te faltan ${fmt(r.puntos - saldo)}`)}
                          </button>
                        )}
                        {viewAction(false)}
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="panel">
          <p className="pn-vacio">{t("Sin premios vigentes.")}</p>
        </div>
      )}
      {movs.length ? (
        <>
          <h2 className="pn-sec-t">{t("Historial de puntos")}</h2>
          <div className="tbl-wrap pn-tbl pn-tbl-mov">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col">{t("Fecha")}</th>
                  <th scope="col">{t("Concepto")}</th>
                  <th scope="col">{t("Puntos")}</th>
                </tr>
              </thead>
              <tbody>
                {movs.map((m, k) => (
                  <tr key={`${m.f}-${m.concepto}-${k}`}>
                    <td className="nowrap pn-mov-f">{m.f}</td>
                    <td className="pn-mov-c">{m.concepto}</td>
                    <td className="nowrap pn-mov-p">
                      <b className={m.puntos >= 0 ? "pn-mas" : "pn-menos"}>
                        {m.puntos >= 0 ? `+${fmt(m.puntos)}` : fmt(m.puntos)}
                      </b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </>
  );
}

