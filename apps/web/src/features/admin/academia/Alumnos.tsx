/* Pestaña Alumnos (APP.stuF): alumnos registrados con filtros y el detalle de cada uno (datos generales, cursos inscritos,
   avance, calificación e historial de intentos). Kirón quitó grupos e inscripción masiva (09/12/2026); la inscripción
   manual vive solo en la pestaña Inscripciones. */
import { useMemo, useState } from "react";
import { isoToMx, type DateRange, type Enrollment, type StudentCourse, type StudentDetail, type StudentOrder, type StudentRow } from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { ApiStatus } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiPatch } from "../../../lib/api";
import { openModal } from "../../../state/modal";
import { attTxt, confirmAction, EmptyRow, EST, FECHAS, FILAS_POR_LOTE, FilterSelect, MiniProgress, qs, SearchBox, StateTag, TablePager, useAction, useAdminApi } from "../common";
import { GB_CLS } from "./Calificaciones";
import { useCourseOptions } from "./options";

function CourseBlock({
  c,
  busy,
  onSetState,
}: {
  c: StudentCourse;
  busy: boolean;
  onSetState: (id: number, estado: "approved" | "cancelled") => void;
}) {
  const t = useT();
  const [rawLabel, rawCls] = EST[c.inscripcion];
  const label = c.accesoActivo
    ? "Acceso activo"
    : c.motivoInactivo === "vencido"
      ? "Vencido"
      : c.motivoInactivo === "cancelado"
        ? "Acceso desactivado"
        : rawLabel;
  const cls = c.accesoActivo ? "st-ok" : c.motivoInactivo === "vencido" || c.motivoInactivo === "cancelado" ? "st-rev" : rawCls;
  const cerrados = c.intentos.filter((x) => !x.enCurso).length;
  const showMetrics = c.accesoActivo || c.avance !== null || c.nota !== null || c.folio !== null || c.intentos.length > 0;
  return (
    <section className="stu-curso">
      <div className="stu-curso-h">
        <b>{c.titulo}</b>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <StateTag cls={cls}>{t(label)}</StateTag>
          {c.accesoActivo ? (
            <button
              type="button"
              className="mini"
              disabled={busy}
              onClick={() => onSetState(c.inscripcionId, "cancelled")}
              aria-label={`${t("Desactivar acceso")} · ${c.titulo}`}
            >
              <Icon name="x" /> {t("Desactivar acceso")}
            </button>
          ) : c.motivoInactivo === "cancelado" ? (
            <button
              type="button"
              className="mini"
              disabled={busy}
              onClick={() => onSetState(c.inscripcionId, "approved")}
              aria-label={`${t("Reactivar acceso")} · ${c.titulo}`}
            >
              <Icon name="check" /> {t("Reactivar acceso")}
            </button>
          ) : null}
        </div>
      </div>
      <p className="sub">
        {t("Inscripción")} · {c.inscrito}
        {c.venceEl ? ` · ${t("Fecha de baja")} · ${isoToMx(c.venceEl)}` : ""}
      </p>
      {showMetrics ? (
        <div className="rows" style={{ margin: "10px 0" }}>
          <div>
            <span>{t("Avance")}</span>
            <MiniProgress pct={c.avance ?? 0} />
          </div>
          <div>
            <span>{t("Calificación final")}</span>
            <b>{c.nota !== null ? c.nota.toFixed(1) : "—"}</b>
          </div>
          <div>
            <span>{t("Estado")}</span>
            {c.estado ? <StateTag cls={GB_CLS[c.estado]}>{t(c.estado)}</StateTag> : <b>—</b>}
          </div>
          <div>
            <span>{t("Intentos del examen final")}</span>
            <b>{t(attTxt(cerrados, c.intentosMax))}</b>
          </div>
          <div>
            <span>{t("Último acceso")}</span>
            <b>{c.ultimoAcceso ?? "—"}</b>
          </div>
          <div>
            <span>{t("Certificado")}</span>
            <b>{c.folio ? `${t("Folio")} ${c.folio}` : t("Sin emitir")}</b>
          </div>
        </div>
      ) : null}
      {c.intentos.length ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <caption className="sr">{`${t("Historial de intentos")} · ${c.titulo}`}</caption>
            <thead>
              <tr>
                <th scope="col">{t("Intento")}</th>
                <th scope="col">{t("Fecha")}</th>
                <th scope="col">{t("Calificación")}</th>
                <th scope="col">{t("Resultado")}</th>
              </tr>
            </thead>
            <tbody>
              {c.intentos.map((x) => (
                <tr key={x.id}>
                  <td>{x.n}</td>
                  <td className="nowrap">{x.f}</td>
                  <td>{x.enCurso ? "—" : x.nota.toFixed(1)}</td>
                  <td>
                    {x.enCurso ? (
                      <StateTag cls="st-draft">{t("En curso")}</StateTag>
                    ) : (
                      <StateTag cls={x.ok ? "st-ok" : "st-rev"}>{t(x.ok ? "Aprobado" : "No aprobado")}</StateTag>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : c.accesoActivo ? (
        <p className="sub">{t("Todavía no presenta el examen final.")}</p>
      ) : null}
    </section>
  );
}

export function StudentView({ correo }: { correo: string }) {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<StudentDetail>("/admin/academia/alumnos/detalle" + qs({ correo }));
  const { busy, run } = useAction();
  const activos = data?.cursos.filter((c) => c.accesoActivo) ?? [];
  const historico = data?.cursos.filter((c) => !c.accesoActivo) ?? [];
  /* QA 24/12/2026: desactivar el acceso se confirma; la confirmación se abre encima del detalle sin cerrarlo. */
  const setState = (id: number, estado: "approved" | "cancelled") => {
    if (estado === "cancelled") {
      const curso = data?.cursos.find((c) => c.inscripcionId === id)?.titulo ?? "";
      confirmAction({
        title: "Desactivar acceso",
        message: t("El alumno deja de entrar a «{c}». Sus constancias emitidas se conservan.").replace("{c}", curso),
        confirm: "Desactivar acceso",
        tone: "danger",
        onConfirm: () => aplicarEstado(id, estado),
      });
      return;
    }
    aplicarEstado(id, estado);
  };
  const aplicarEstado = (id: number, estado: "approved" | "cancelled") => {
    void run(
      () => apiPatch<Enrollment>(`/admin/inscripciones/${id}`, { estado }),
      estado === "cancelled"
        ? "Acceso desactivado. Los certificados emitidos se conservan."
        : "Acceso reactivado. El alumno ya puede entrar al curso.",
    ).then((ok) => {
      if (ok) refetch();
    });
  };
  return (
    <div className="modal-b stu-detalle">
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {data ? (
        <>
          <h3 className="stu-sec">{t("Datos generales")}</h3>
          <div className="rows">
            <div>
              <span>{t("Nombre")}</span>
              <b>{data.nombre}</b>
            </div>
            <div>
              <span>{t("Correo")}</span>
              <b>{data.correo}</b>
            </div>
            <div>
              <span>{t("Fecha de registro")}</span>
              <b>{data.registro}</b>
            </div>
            <div>
              <span>{t("Acceso activo hoy")}</span>
              <b>{activos.length}</b>
            </div>
            <div>
              <span>{t("Histórico de cursos")}</span>
              <b>{data.cursos.length}</b>
            </div>
          </div>
          <h3 className="stu-sec">
            {t("Acceso vigente")} ({activos.length})
          </h3>
          {activos.length ? (
            activos.map((c) => <CourseBlock key={c.s} c={c} busy={busy} onSetState={setState} />)
          ) : (
            <p className="sub">{t("No tiene cursos con acceso activo hoy.")}</p>
          )}
          <h3 className="stu-sec">
            {t("Histórico de inscripciones")} ({historico.length})
          </h3>
          {historico.length ? (
            historico.map((c) => <CourseBlock key={c.s} c={c} busy={busy} onSetState={setState} />)
          ) : (
            <p className="sub">{t("Sin cursos vencidos ni desactivados.")}</p>
          )}
        </>
      ) : null}
    </div>
  );
}

export const openStudent = (s: Pick<StudentRow, "nombre" | "correo">) => openModal({ title: "Detalle del alumno", size: "md", content: <StudentView correo={s.correo} /> });

export function AlumnosTab() {
  const t = useT();
  const copts = useCourseOptions();
  const [f, setF] = useState<{ curso: string; rango: DateRange; orden: StudentOrder; q: string }>({ curso: "", rango: "", orden: "recientes", q: "" });
  const [page, setPage] = useState(1);
  const students = useAdminApi<StudentRow[]>("/admin/academia/alumnos" + qs(f));
  const set = (k: keyof typeof f) => (v: string) => {
    setF((p) => ({ ...p, [k]: v }));
    setPage(1);
  };
  const allRows = useMemo(() => students.data ?? [], [students.data]);
  const pageRows = useMemo(() => {
    const start = (page - 1) * FILAS_POR_LOTE;
    return allRows.slice(start, start + FILAS_POR_LOTE);
  }, [allRows, page]);

  return (
    <>
      <h3 style={{ margin: "0 0 14px", fontSize: 22 }}>{t("Alumnos registrados")}</h3>
      <div className="tool-row">
        <FilterSelect id="sf1" label="Curso" value={f.curso} options={[["", "Todos los cursos"], ...copts]} translate={(v) => v === ""} onChange={set("curso")} />
        <FilterSelect id="sf2" label="Registro" value={f.rango} options={FECHAS} onChange={set("rango")} />
        <FilterSelect
          id="sf3"
          label="Orden"
          value={f.orden}
          options={[
            ["recientes", "Más recientes"],
            ["nombre", "Nombre (A-Z)"],
            ["cursos", "Más cursos"],
          ]}
          onChange={set("orden")}
        />
        <span className="grow" />
        <SearchBox value={f.q} placeholder="Buscar nombre o correo" onSearch={set("q")} loading={students.loading && Boolean(students.data)} />
      </div>
      <ApiStatus loading={students.loading && !students.data} error={students.error} onRetry={students.refetch} />
      <div className={students.loading && students.data ? "tbl-wrap is-loading" : "tbl-wrap"}>
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">{t("Nombre")}</th>
              <th scope="col">{t("Correo")}</th>
              <th scope="col">{t("Fecha de registro")}</th>
              <th scope="col">{t("Cursos inscritos")}</th>
              <th scope="col">
                <span className="sr">{t("Acciones")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((s) => (
              <tr key={s.correo}>
                <td>
                  <b style={{ color: "var(--web-navy)" }}>{s.nombre}</b>
                </td>
                <td>{s.correo}</td>
                <td className="nowrap">{s.registro}</td>
                <td>{s.cursos}</td>
                <td className="nowrap">
                  <button type="button" className="mini" onClick={() => openStudent(s)} aria-label={`${t("Ver alumno")} · ${s.nombre}`}>
                    <Icon name="eye" /> {t("Ver alumno")}
                  </button>
                </td>
              </tr>
            ))}
            {students.data && !students.data.length ? <EmptyRow cols={5}>{t("No hay alumnos con esos filtros.")}</EmptyRow> : null}
          </tbody>
        </table>
      </div>
      <TablePager total={allRows.length} page={page} onPage={setPage} label="Páginas de alumnos" />
      {!f.q && !f.curso && (students.data?.length ?? 0) >= 200 ? (
        <p className="sub" style={{ marginTop: 12 }}>
          {t("Se muestran los alumnos con cursos y las 200 cuentas más recientes. Para encontrar a alguien más, búscalo por nombre o correo.")}
        </p>
      ) : null}
    </>
  );
}
