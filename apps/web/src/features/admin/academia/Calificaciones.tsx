/* Pestaña Calificaciones (libro de calificaciones, APP.gbFilter, APP.history) y descarga a Excel. */
import { useMemo, useState } from "react";
import { normalize, type GradebookRow, type GradebookState, type HistoryEvent, type ReporteAprobados } from "@kiron/shared";
import { ICONS } from "../../../components/icons";
import { Icon, type IconName } from "../../../components/Icon";
import { ApiStatus, Notice } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiGet } from "../../../lib/api";
import { openModal } from "../../../state/modal";
import { toast } from "../../../state/toasts";
import { attTxt, downloadApiBinary, downloadApiCsv, EmptyRow, FILAS_POR_LOTE, FilterSelect, MiniProgress, qs, SearchBox, StateTag, TablePager, useAction, useAdminApi } from "../common";
import { useCourseOptions } from "./options";

export const GB_CLS: Record<GradebookState, string> = { Aprobado: "st-ok", Inactivo: "st-draft", "Sin intentos": "st-rev", "En curso": "st-draft" };
const iconOf = (s: string): IconName => (s in ICONS ? (s as IconName) : "circle-dot");

function History({ u, s, titulo }: { u: string; s: string; titulo: string }) {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<HistoryEvent[]>("/admin/academia/calificaciones/historial" + qs({ alumno: u, curso: s }));
  return (
    <div className="modal-b">
      <p style={{ color: "var(--muted)", marginBottom: 14 }}>
        {titulo} · {t("historial")}
      </p>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {data ? (
        <div className="hist">
          {data.map((x, i) => (
            <div key={i}>
              <Icon name={iconOf(x.icono)} />
              <span>{t(x.texto)}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export const reportCsv = async (tipo: string, query = "") => {
  if (await downloadApiCsv(`/admin/academia/reportes/${tipo}${query}`, `reporte-${tipo}-kiron.csv`)) toast("Reporte descargado");
};

type GbEstadoFiltro = "" | GradebookState | "pendientes";

const ESTADOS_GB: Array<[GbEstadoFiltro, string]> = [
  ["", "Todos los estados"],
  ["Aprobado", "Aprobados"],
  ["pendientes", "Pendientes / No aprobados"],
  ["En curso", "En curso"],
  ["Sin intentos", "Sin intentos"],
  ["Inactivo", "Inactivo"],
];

export function CalificacionesTab() {
  const t = useT();
  const copts = useCourseOptions();
  const [curso, setCurso] = useState("");
  const [estado, setEstado] = useState<GbEstadoFiltro>("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { data, loading, error, refetch } = useAdminApi<GradebookRow[]>("/admin/academia/calificaciones" + qs({ curso }));
  const rows = useMemo(() => data ?? [], [data]);
  const passed = useMemo(() => rows.filter((r) => r.estado === "Aprobado"), [rows]);
  const notPassed = rows.length - passed.length;
  const passPct = rows.length ? Math.round((passed.length / rows.length) * 100) : 0;

  const filtered = useMemo(() => {
    const nq = normalize(q.trim());
    return rows.filter((r) => {
      if (estado === "pendientes" && r.estado === "Aprobado") return false;
      if (estado && estado !== "pendientes" && r.estado !== estado) return false;
      if (nq && !normalize(`${r.nombre} ${r.correo}`).includes(nq)) return false;
      return true;
    });
  }, [rows, estado, q]);

  const pageRows = useMemo(() => {
    const start = (page - 1) * FILAS_POR_LOTE;
    return filtered.slice(start, start + FILAS_POR_LOTE);
  }, [filtered, page]);

  const { busy, run } = useAction();

  const downloadPassedReport = () =>
    run(
      async () => {
        const [r, { descargarReportePdf }] = await Promise.all([apiGet<ReporteAprobados>("/admin/academia/reportes/aprobados" + qs({ curso })), import("./reportePdf")]);
        await descargarReportePdf(r, curso, t);
        return r;
      },
      "Reporte de aprobados descargado",
      "No se pudo generar el reporte. Intenta de nuevo.",
    );

  const downloadExcel = () =>
    run(
      async () => {
        const ok = await downloadApiBinary(
          "/admin/academia/calificaciones/excel" + qs({ curso, estado, q: q.trim() }),
          `calificaciones-${curso || "todos"}-kiron.xlsx`,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
        if (!ok) throw new Error("download failed");
        return ok;
      },
      "Reporte en Excel descargado",
      "No se pudo generar el archivo de Excel. Intenta de nuevo.",
    );

  return (
    <>
      <div className="kpis kpis-3" style={{ marginBottom: 18 }}>
        <button type="button" className={`kpi kpi-btn ${estado === "" ? "on" : ""}`} aria-pressed={estado === ""} onClick={() => (setEstado(""), setPage(1))}>
          <small>{t("Total alumnos")}</small>
          <b>{rows.length}</b>
          <span className="trend">{t(curso ? "En el curso seleccionado" : "En todos los cursos")}</span>
        </button>
        <button type="button" className={`kpi kpi-btn ${estado === "Aprobado" ? "on" : ""}`} aria-pressed={estado === "Aprobado"} onClick={() => (setEstado((e) => (e === "Aprobado" ? "" : "Aprobado")), setPage(1))}>
          <small>{t("Aprobados")}</small>
          <b>{passed.length}</b>
          <span className="trend">{`${passPct}% ${t("de aprobación")}`}</span>
        </button>
        <button type="button" className={`kpi kpi-btn ${estado === "pendientes" ? "on" : ""}`} aria-pressed={estado === "pendientes"} onClick={() => (setEstado((e) => (e === "pendientes" ? "" : "pendientes")), setPage(1))}>
          <small>{t("Pendientes / No aprobados")}</small>
          <b>{notPassed}</b>
          <span className="trend">{t("En curso, sin intentos o inactivos")}</span>
        </button>
      </div>
      <div className="tool-row">
        <FilterSelect id="gbf" label="Curso" value={curso} options={[["", "Todos los cursos"], ...copts]} translate={(v) => v === ""} onChange={(v) => (setCurso(v), setPage(1))} />
        <FilterSelect id="gbe" label="Estado" value={estado} options={ESTADOS_GB} onChange={(v) => (setEstado(v as GbEstadoFiltro), setPage(1))} />
        <span className="grow" />
        <SearchBox value={q} placeholder="Buscar alumno o correo" onSearch={(v) => (setQ(v), setPage(1))} loading={loading && Boolean(data)} />
        <button type="button" className="btn btn-primary btn-sm" onClick={downloadPassedReport} disabled={busy || !rows.length}>
          <Icon name="download" /> {t("Reporte de aprobados (PDF)")}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={downloadExcel} disabled={busy || !filtered.length}>
          <Icon name="file-spreadsheet" /> {t("Exportar a Excel")}
        </button>
      </div>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      <div className={loading && data ? "tbl-wrap is-loading" : "tbl-wrap"}>
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">{t("Alumno")}</th>
              <th scope="col">{t("Curso")}</th>
              <th scope="col">{t("Avance")}</th>
              <th scope="col">{t("Calificación")}</th>
              <th scope="col">{t("Intentos del examen final")}</th>
              <th scope="col">{t("Último acceso")}</th>
              <th scope="col">{t("Estado")}</th>
              <th scope="col">
                <span className="sr">{t("Acciones")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr key={`${r.u}|${r.s}`}>
                <td>
                  <b style={{ color: "var(--web-navy)" }}>{r.nombre}</b>
                  {r.correo && r.correo !== r.nombre ? <small style={{ display: "block", color: "var(--muted)" }}>{r.correo}</small> : null}
                </td>
                <td>{r.titulo}</td>
                <td>
                  <MiniProgress pct={r.avance} />
                </td>
                <td>{r.nota !== null ? r.nota.toFixed(1) : "—"}</td>
                <td>{t(attTxt(r.intentosUsados, r.intentosMax))}</td>
                <td>{r.ultimoAcceso}</td>
                <td>
                  <StateTag cls={GB_CLS[r.estado]}>{t(r.estado)}</StateTag>
                </td>
                <td className="nowrap">
                  <button
                    type="button"
                    className="mini"
                    aria-label={`${t("Historial")} · ${r.nombre}`}
                    onClick={() => openModal({ title: r.nombre, content: <History u={r.u} s={r.s} titulo={r.titulo} />, size: "sm" })}
                  >
                    <Icon name="history" /> {t("Historial")}
                  </button>
                </td>
              </tr>
            ))}
            {data && !filtered.length ? <EmptyRow cols={8}>{t("No hay alumnos con esos filtros.")}</EmptyRow> : null}
          </tbody>
        </table>
      </div>
      <TablePager total={filtered.length} page={page} onPage={setPage} label="Páginas de calificaciones" />
      <Notice style={{ marginTop: 16 }}>
        {t("El libro de calificaciones se llena solo: cada lección vista, cada intento de examen y cada certificado queda en el historial del alumno.")}
      </Notice>
    </>
  );
}
