/* Tablero con cifras reales (decisión del 11/12/2026): médicos, inscripciones, registros a webinars y constancias, sus
   últimos 6 meses, los próximos webinars, los cursos con más inscritos y lo que espera una acción del equipo. También la
   verificación de cédulas (verifPanel(), APP.verify), que usa Usuarios. */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { gsap } from "gsap";
import type { CedulaList, CedulaVerification, ContadorTablero, Dashboard } from "@kiron/shared";
import { Icon, type IconName } from "../../components/Icon";
import { ApiStatus } from "../../components/ui";
import { useT } from "../../i18n";
import { apiPost } from "../../lib/api";
import { cx } from "../../lib/cx";
import { prefersReducedMotion } from "../../lib/motion";
import { toast } from "../../state/toasts";
import { confirmAction, DateRangeBar, downloadApiCsv, initialsOf, qs, StateTag, useAction, useAdminApi, type DateRangeFilterValue } from "./common";
import { MainHead } from "./Shell";

const num = (n: number) => n.toLocaleString("es-MX");
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"] as const;
const mesCorto = (m: string) => MESES[Number(m.slice(5, 7)) - 1] ?? m;

type Serie = "registros" | "inscripciones" | "constancias";
const SERIES: ReadonlyArray<readonly [Serie, string]> = [
  ["registros", "Registros a webinars"],
  ["inscripciones", "Inscripciones"],
  ["constancias", "Constancias"],
];

/* Tendencia del mes en curso contra el anterior. Sin mes anterior no hay porcentaje. */
function Tendencia({ c }: { c: ContadorTablero }) {
  const t = useT();
  if (!c.mesAnterior)
    return (
      <span className="tb-trend">
        {c.mes ? t("{n} este mes").replace("{n}", num(c.mes)) : t("Sin altas este mes")}
      </span>
    );
  const pct = Math.round(((c.mes - c.mesAnterior) / c.mesAnterior) * 100);
  return (
    <span className={cx("tb-trend", pct < 0 && "baja")}>
      <Icon name="trending-up" />{" "}
      <span>
        {pct > 0 ? "+" : ""}
        {pct} % {t("vs. mes anterior")} · {t("{n} este mes").replace("{n}", num(c.mes))}
      </span>
    </span>
  );
}

function Kpi({ icono, nombre, c }: { icono: IconName; nombre: string; c: ContadorTablero }) {
  const t = useT();
  return (
    <div className="tb-kpi">
      <span className="tb-kpi-ic" aria-hidden="true">
        <Icon name={icono} />
      </span>
      <small>{t(nombre)}</small>
      <b>{num(c.total)}</b>
      <Tendencia c={c} />
    </div>
  );
}

/* Barras de un indicador por mes: una sola serie a la vez (se elige arriba), valor encima y tabla para lectores. */
function PorMes({ data, filtered }: { data: Dashboard["porMes"]; filtered: boolean }) {
  const t = useT();
  const [serie, setSerie] = useState<Serie>("registros");
  const ref = useRef<HTMLDivElement>(null);
  const max = Math.max(1, ...data.map((m) => m[serie]));
  const nombre = SERIES.find((x) => x[0] === serie)![1];
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    const tw = gsap.from(el.querySelectorAll(".tb-bar i"), { scaleY: 0, transformOrigin: "bottom", duration: 0.7, stagger: 0.05, ease: "power3.out" });
    return () => {
      tw.revert();
    };
  }, [data, serie]);
  return (
    <div className="panel tb-chart">
      <div className="tb-chart-h">
        <div>
          <h3>{t(nombre)}</h3>
          <p className="sub">{t(filtered ? "Por mes, periodo seleccionado" : "Por mes, últimos 6 meses")}</p>
        </div>
        <div className="seg seg-sm" role="group" aria-label={t("Indicador")}>
          {SERIES.map(([k, l]) => (
            <button key={k} type="button" className={cx(serie === k && "on")} aria-pressed={serie === k} onClick={() => setSerie(k)}>
              {t(l)}
            </button>
          ))}
        </div>
      </div>
      <div className="tb-bars" ref={ref} aria-hidden="true">
        {data.map((m) => (
          <div className="tb-bar" key={m.mes} title={`${t(mesCorto(m.mes))} ${m.mes.slice(0, 4)}: ${num(m[serie])}`}>
            <em>{num(m[serie])}</em>
            <i style={{ height: `${Math.max(2, Math.round((m[serie] / max) * 100))}%` }} />
            <span>{t(mesCorto(m.mes))}</span>
          </div>
        ))}
      </div>
      <table className="sr">
        <caption>{t(nombre)}</caption>
        <tbody>
          {data.map((m) => (
            <tr key={m.mes}>
              <th scope="row">{`${t(mesCorto(m.mes))} ${m.mes.slice(0, 4)}`}</th>
              <td>{m[serie]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pendientes({ d }: { d: Dashboard }) {
  const t = useT();
  const filas: Array<[IconName, string, number, string]> = [
    ["badge-check", "Inscripciones por aprobar", d.pendientes.inscripciones, "/admin/academia/inscripciones"],
    ...(d.pendientes.perfilesIncompletos !== null ? [["user-x", "Médicos con perfil incompleto", d.pendientes.perfilesIncompletos, "/admin/medicos"] as [IconName, string, number, string]] : []),
    ...(d.ejemplo ? [["shield-check", "Cédulas por verificar", d.cedulasPendientes, "/admin/medicos"] as [IconName, string, number, string]] : []),
  ];
  return (
    <div className="panel">
      <h3>{t("Pendientes")}</h3>
      <p className="sub">{t("Lo que espera una acción del equipo")}</p>
      <div className="tb-lista">
        {filas.map(([ic, l, n, to]) => (
          <Link key={l} className={cx("tb-pend", n > 0 && "hay")} to={to}>
            <Icon name={ic} />
            <span>{t(l)}</span>
            <b>{num(n)}</b>
            <Icon name="chevron-right" />
          </Link>
        ))}
      </div>
    </div>
  );
}

function ProximosWebinars({ w }: { w: Dashboard["proximosWebinars"] }) {
  const t = useT();
  return (
    <div className="panel">
      <div className="tb-panel-h">
        <h3>{t("Próximos webinars")}</h3>
        <Link className="mini" to="/admin/webinars">
          {t("Ver todos")} <Icon name="chevron-right" />
        </Link>
      </div>
      {w.length ? (
        <div className="tb-lista">
          {w.map((x) => (
            <div className="tb-web" key={x.slug}>
              <span className="tb-fecha">
                <b>{x.fecha.slice(0, 2)}</b>
                <small>{t(MESES[Number(x.fecha.slice(3, 5)) - 1] ?? "")}</small>
              </span>
              <div>
                <b>{x.titulo}</b>
                <small>
                  {x.enVivo ? <span className="tb-vivo">{t("En vivo")}</span> : `${x.fecha} · ${x.hora} h`}
                </small>
              </div>
              <span className="tb-num">
                <b>{num(x.registrados)}</b>
                <small>{t("registrados")}</small>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="ce-hint">{t("No hay webinars publicados por venir.")}</p>
      )}
    </div>
  );
}

function TopCursos({ c }: { c: Dashboard["topCursos"] }) {
  const t = useT();
  const max = Math.max(1, ...c.map((x) => x.inscritos));
  return (
    <div className="panel">
      <div className="tb-panel-h">
        <h3>{t("Cursos con más inscritos")}</h3>
        <Link className="mini" to="/admin/academia/cursos">
          {t("Ver cursos")} <Icon name="chevron-right" />
        </Link>
      </div>
      {c.length ? (
        <div className="tb-lista">
          {c.map((x) => (
            <div className="tb-curso" key={x.slug}>
              <div>
                <span>{x.titulo}</span>
                <b>{num(x.inscritos)}</b>
              </div>
              <i aria-hidden="true">
                <s style={{ width: `${Math.round((x.inscritos / max) * 100)}%` }} />
              </i>
            </div>
          ))}
        </div>
      ) : (
        <p className="ce-hint">{t("Todavía no hay inscripciones aprobadas.")}</p>
      )}
    </div>
  );
}

export function TableroPage() {
  const t = useT();
  const [rango, setRango] = useState<DateRangeFilterValue>({ mes: "", desde: "", hasta: "" });
  const invalid = Boolean(rango.desde && rango.hasta && rango.desde > rango.hasta);
  const query = invalid ? "" : qs(rango);
  const filtered = Boolean(!invalid && (rango.mes || rango.desde || rango.hasta));
  const { data, loading, error, refetch } = useAdminApi<Dashboard>("/admin/tablero" + query);
  const exportCsv = async () => {
    if (await downloadApiCsv("/admin/tablero" + qs({ formato: "csv", ...(invalid ? {} : rango) }), "tablero-kiron.csv")) toast("Tablero exportado");
  };
  return (
    <>
      <MainHead
        title="Tablero"
        sub={data ? `Cifras al ${data.corte}${data.ejemplo ? " · datos del demo" : ""}` : "Uso de la plataforma"}
        actions={
          <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={!data}>
            <Icon name="download" /> {t("Exportar")}
          </button>
        }
      />
      <DateRangeBar idPrefix="tb" value={rango} onChange={setRango} />
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {data ? (
        <>
          <div className="tb-kpis">
            <Kpi icono="users" nombre="Médicos registrados" c={data.medicos} />
            <Kpi icono="graduation-cap" nombre="Inscripciones a cursos" c={data.inscripciones} />
            <Kpi icono="video" nombre="Registros a webinars" c={data.registrosWebinars} />
            <Kpi icono="award" nombre="Constancias emitidas" c={data.constancias} />
          </div>
          <div className="tb-grid">
            <PorMes data={data.porMes} filtered={filtered} />
            <Pendientes d={data} />
            <ProximosWebinars w={data.proximosWebinars} />
            <TopCursos c={data.topCursos} />
          </div>
        </>
      ) : null}
    </>
  );
}

function VerifRow({ m }: { m: CedulaVerification }) {
  const t = useT();
  const { busy, run } = useAction();
  /* QA 24/12/2026: aprobar la cédula avisa por correo y suma puntos; se confirma antes. */
  const approve = () =>
    confirmAction({
      title: "Aprobar cédula",
      message: t("Se marca a {n} como médico verificado, se le avisa por correo y suma sus puntos del Club MVZ.").replace("{n}", m.nombre),
      confirm: "Aprobar cédula",
      onConfirm: aprobar,
    });
  const aprobar = () =>
    run(
      () => apiPost<CedulaVerification>(`/admin/medicos/verificaciones/${m.id}/aprobar`),
      /* toast() traduce: la parte fija va en español después de " · ". */
      `${m.nombre} · verificado. Se le avisó por correo y sumó sus puntos del Club MVZ.`,
    );
  return (
    <div className="list-row">
      <span className="avatar" style={{ width: 36, height: 36, fontSize: 13 }} aria-hidden="true">
        {initialsOf(m.nombre)}
      </span>
      <div>
        <b>{m.nombre}</b>
        <small>
          {t("Cédula")} {m.cedula}
        </small>
      </div>
      <span className="end">
        {m.verificado ? (
          <StateTag cls="st-ok">{t("Verificado")}</StateTag>
        ) : (
          <>
            <button type="button" className="mini" onClick={() => toast("En el sitio real abre la consulta de la SEP con la cédula")}>
              <Icon name="eye" /> {t("Consultar")}
            </button>{" "}
            <button type="button" className="btn btn-primary btn-sm" onClick={approve} disabled={busy} aria-label={`${t("Aprobar")} · ${m.nombre}`}>
              {t("Aprobar")}
            </button>
          </>
        )}
      </span>
    </div>
  );
}

export function VerifPanel() {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<CedulaList>("/admin/medicos/verificaciones");
  const pend = data?.filter((v) => !v.verificado).length ?? 0;
  return (
    <div className="panel" id="verif">
      <h3>{t("Verificación de cédulas")}</h3>
      <p className="sub">
        {pend} {t("pendientes · se valida en la consulta pública de la SEP")}
      </p>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {data?.map((m) => <VerifRow key={m.id} m={m} />)}
    </div>
  );
}
