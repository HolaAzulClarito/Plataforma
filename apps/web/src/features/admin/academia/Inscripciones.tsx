/* Pestaña Inscripciones (APP.enrF, enrSel, enrAll, enrSet, enrBulk, enrNew, enrNewSave). La inscripción aprobada es el
   único control de acceso; el precio no interviene. */
import { useDeferredValue, useEffect, useMemo, useState, type FormEvent } from "react";
import type {
  AdminEnrollRequest,
  AdminEnrollment,
  AdminEnrollmentList,
  DateRange,
  Enrollment,
  EnrollmentBulkRequest,
  EnrollmentImportRequest,
  EnrollmentImportResult,
  EnrollmentState,
  StudentRow,
} from "@kiron/shared";
import { isoToMx, normalize } from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { ApiStatus, Notice } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiPatch, apiPost } from "../../../lib/api";
import { closeModal, openModal } from "../../../state/modal";
import { navigate } from "../../../state/session";
import { toast } from "../../../state/toasts";
import { confirmAction, EmptyRow, EST, FECHAS, FILAS_POR_LOTE, FilterSelect, qs, SearchBox, StateTag, TablePager, useAction, useAdminApi } from "../common";
import { useCourseOptions } from "./options";

const KPIS: Array<[EnrollmentState, string, string]> = [
  ["approved", "Aprobadas", "Dan acceso al curso"],
  ["pending", "Pendientes", "Solicitudes por revisar"],
  ["cancelled", "Canceladas", "Sin acceso; los certificados se conservan"],
];

const okMsg = (st: EnrollmentState) =>
  st === "approved" ? "Inscripción aprobada. El alumno ya ve el curso en su panel." : "Inscripción cancelada. El alumno pierde el acceso; sus certificados se conservan.";

function EnrollRow({ e, checked, onCheck }: { e: AdminEnrollment; checked: boolean; onCheck: (on: boolean) => void }) {
  const t = useT();
  const { busy, run } = useAction();
  const set = (st: EnrollmentState) => run(() => apiPatch<Enrollment>(`/admin/inscripciones/${e.id}`, { estado: st }), okMsg(st));
  const [label, cls] = EST[e.st];
  return (
    <tr>
      <td className="chk">
        <input type="checkbox" aria-label={`${t("Seleccionar a")} ${e.nombre}`} checked={checked} onChange={(x) => onCheck(x.target.checked)} />
      </td>
      <td>
        <b style={{ color: "var(--web-navy)" }}>{e.nombre}</b>
        {e.correo !== e.nombre ? <small style={{ display: "block", color: "var(--muted)" }}>{e.correo}</small> : null}
      </td>
      <td>{e.titulo}</td>
      <td className="nowrap">{e.f}</td>
      <td>
        {e.st === "approved" && e.vencida ? <StateTag cls="st-rev">{t("Vencida")}</StateTag> : <StateTag cls={cls}>{t(label)}</StateTag>}
        {e.venceEfectiva ? (
          <small style={{ display: "block", color: "var(--muted)", marginTop: 3 }}>
            {t("Baja")} · {isoToMx(e.venceEfectiva)}
          </small>
        ) : null}
      </td>
      <td>{t(e.por)}</td>
      <td className="nowrap">
        {e.st !== "approved" ? (
          <button type="button" className="mini" disabled={busy} onClick={() => set("approved")} aria-label={`${t("Aprobar")} · ${e.nombre} · ${e.titulo}`}>
            <Icon name="check" /> {t("Aprobar")}
          </button>
        ) : null}
        {e.st !== "cancelled" ? (
          <>
            {" "}
            <button type="button" className="mini" disabled={busy} onClick={() => set("cancelled")} aria-label={`${t("Cancelar")} · ${e.nombre} · ${e.titulo}`}>
              <Icon name="x" /> {t("Cancelar")}
            </button>
          </>
        ) : null}
      </td>
    </tr>
  );
}

export function InscripcionesTab() {
  const t = useT();
  const copts = useCourseOptions();
  const [f, setF] = useState<{ curso: string; estado: "" | EnrollmentState; q: string; rango: DateRange }>({ curso: "", estado: "", q: "", rango: "" });
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const counts = useAdminApi<AdminEnrollmentList>("/admin/inscripciones");
  const { data, loading, error, refetch } = useAdminApi<AdminEnrollmentList>("/admin/inscripciones" + qs(f));
  const { busy, run } = useAction();
  const rows = useMemo(() => data?.items ?? [], [data]);
  const pageRows = useMemo(() => {
    const start = (page - 1) * FILAS_POR_LOTE;
    return rows.slice(start, start + FILAS_POR_LOTE);
  }, [rows, page]);
  const setFilter = (k: keyof typeof f, v: string) => {
    setF((p) => ({ ...p, [k]: v }));
    setPage(1);
    setSel(new Set());
  };
  const allOn = rows.length > 0 && rows.every((e) => sel.has(e.id));
  const bulk = async (estado: EnrollmentState) => {
    if (!sel.size) {
      toast("Selecciona al menos una inscripción");
      return;
    }
    /* QA 24/12/2026: aprobar o cancelar en lote avisa al médico; se confirma antes. */
    const n = sel.size;
    const aprobar = estado === "approved";
    confirmAction({
      title: aprobar ? "Aprobar inscripciones" : "Cancelar inscripciones",
      message: (aprobar
        ? n === 1 ? t("Se aprobará 1 inscripción y el médico tendrá acceso al curso.") : t("Se aprobarán {n} inscripciones y los médicos tendrán acceso al curso.")
        : n === 1 ? t("Se cancelará 1 inscripción y el médico perderá el acceso al curso.") : t("Se cancelarán {n} inscripciones y los médicos perderán el acceso al curso.")
      ).replace("{n}", String(n)),
      confirm: aprobar ? "Aprobar" : "Cancelar inscripciones",
      tone: aprobar ? undefined : "danger",
      onConfirm: () => aplicarLote(estado),
    });
  };
  const aplicarLote = async (estado: EnrollmentState) => {
    const body: EnrollmentBulkRequest = { ids: [...sel], estado };
    const r = await run(
      () => apiPost<{ actualizadas: number }>("/admin/inscripciones/lote", body),
      ({ actualizadas: n }) =>
        estado === "approved" ? (n === 1 ? "1 inscripción aprobada" : `${n} inscripciones aprobadas`) : n === 1 ? "1 inscripción cancelada" : `${n} inscripciones canceladas`,
    );
    if (r) setSel(new Set());
  };
  const conteo = counts.data?.conteo;

  return (
    <>
      <div className="kpis kpis-3">
        {KPIS.map(([k, label, sub]) => (
          <button key={k} type="button" className={`kpi kpi-btn ${f.estado === k ? "on" : ""}`} aria-pressed={f.estado === k} onClick={() => setFilter("estado", f.estado === k ? "" : k)}>
            <small>{t(label)}</small>
            <b>{conteo?.[k] ?? 0}</b>
            <span className="trend">{t(sub)}</span>
          </button>
        ))}
      </div>
      <div className="tool-row">
        <FilterSelect id="ef1" label="Curso" value={f.curso} options={[["", "Todos los cursos"], ...copts]} translate={(v) => v === ""} onChange={(v) => setFilter("curso", v)} />
        <FilterSelect
          id="ef2"
          label="Estado"
          value={f.estado}
          options={[
            ["", "Todos"],
            ["approved", "Aprobadas"],
            ["pending", "Pendientes"],
            ["cancelled", "Canceladas"],
          ]}
          onChange={(v) => setFilter("estado", v)}
        />
        <FilterSelect id="ef3" label="Fecha" value={f.rango} options={FECHAS} onChange={(v) => setFilter("rango", v)} />
        <span className="grow" />
        <SearchBox value={f.q} placeholder="Buscar alumno o correo" onSearch={(v) => setFilter("q", v)} loading={loading && Boolean(data)} />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => openImportEnroll()}>
          <Icon name="upload" /> {t("Importar listado (Excel)")}
        </button>
      </div>
      <div className="bulk" id="bulkE">
        <label className="ce-chk">
          <input type="checkbox" id="selAllE" checked={allOn} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((x) => x.id)) : new Set())} />{" "}
          <span>
            {t("Seleccionar los")} {rows.length} {t("resultados")}
          </span>
        </label>
        <span className="bulk-n" aria-live="polite">
          {sel.size ? (sel.size === 1 ? t("1 seleccionada") : `${sel.size} ${t("seleccionadas")}`) : t("Ninguna seleccionada")}
        </span>
        <span className="grow" />
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => bulk("approved")}>
          <Icon name="check" /> {t("Aprobar")}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => bulk("cancelled")}>
          <Icon name="x" /> {t("Cancelar inscripciones")}
        </button>
      </div>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      <div className={loading && data ? "tbl-wrap is-loading" : "tbl-wrap"}>
        <table className="tbl">
          <thead>
            <tr>
              <th className="chk" scope="col">
                <span className="sr">{t("Seleccionar")}</span>
              </th>
              <th scope="col">{t("Alumno")}</th>
              <th scope="col">{t("Curso")}</th>
              <th scope="col">{t("Fecha")}</th>
              <th scope="col">{t("Estado")}</th>
              <th scope="col">{t("Inscrito por")}</th>
              <th scope="col">
                <span className="sr">{t("Acciones")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((e) => (
              <EnrollRow
                key={e.id}
                e={e}
                checked={sel.has(e.id)}
                onCheck={(on) =>
                  setSel((s) => {
                    const n = new Set(s);
                    if (on) n.add(e.id);
                    else n.delete(e.id);
                    return n;
                  })
                }
              />
            ))}
            {data && !rows.length ? <EmptyRow cols={7}>{t("No hay inscripciones con esos filtros.")}</EmptyRow> : null}
          </tbody>
        </table>
      </div>
      <TablePager total={rows.length} page={page} onPage={setPage} label="Páginas de inscripciones" />
      <Notice style={{ marginTop: 16 }}>
        {t(
          "La inscripción es el único control de acceso: no hay cobro en línea y el precio del curso no interviene. Solo una inscripción aprobada abre el curso. Al cancelarla, el médico pierde el acceso al contenido, pero conserva sus certificados emitidos. En la plataforma, las acciones en lote se procesan en segundo plano para miles de registros.",
        )}
      </Notice>
    </>
  );
}

/* Inscripción manual de alumnos registrados a un curso (estilo modal Manual Enrollment). Quedan aprobadas. */
export function EnrollForm({ preselect }: { preselect?: string }) {
  const t = useT();
  const copts = useCourseOptions();
  /* La búsqueda va a la API: con cuentas reales la lista trae solo a los inscritos y a las cuentas más recientes. */
  const [busqueda, setBusqueda] = useState("");
  const students = useAdminApi<StudentRow[]>("/admin/academia/alumnos" + qs({ q: busqueda }));
  const [curso, setCurso] = useState("");
  const [venceEl, setVenceEl] = useState("");
  const [filter, setFilter] = useState("");
  const deferredFilter = useDeferredValue(filter);
  useEffect(() => {
    const id = setTimeout(() => setBusqueda(filter.trim()), 300);
    return () => clearTimeout(id);
  }, [filter]);
  /* correo -> nombre: el elegido conserva su nombre aunque la búsqueda cambie la lista. */
  const [picked, setPicked] = useState<Map<string, string>>(new Map(preselect ? [[preselect, ""]] : []));
  const { busy, run } = useAction();

  const allStudents = students.data ?? [];
  const byEmail = useMemo(() => new Map(allStudents.map((s) => [s.correo, s])), [allStudents]);
  const visible = useMemo(() => {
    const q = normalize(deferredFilter.trim());
    return allStudents.filter((s) => !q || normalize(`${s.nombre} ${s.correo}`).includes(q));
  }, [allStudents, deferredFilter]);

  const toggle = (correo: string, nombre = "") =>
    setPicked((p) => {
      const n = new Map(p);
      if (n.has(correo)) n.delete(correo);
      else n.set(correo, nombre);
      return n;
    });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!curso) {
      toast("Selecciona un curso");
      return;
    }
    if (!picked.size) {
      toast("Elige al menos un estudiante");
      return;
    }
    const body: AdminEnrollRequest = { curso, correos: [...picked.keys()], ...(venceEl ? { venceEl } : {}) };
    const n = picked.size;
    const r = await run(
      () => apiPost<{ inscritas: Enrollment[] }>("/admin/inscripciones", body),
      n === 1 ? "1 alumno inscrito. Ya ve el curso en su panel." : `${n} alumnos inscritos. Ya ven el curso en su panel.`,
    );
    if (r) {
      closeModal();
      navigate("/admin/academia/inscripciones");
    }
  };

  return (
    <form className="modal-b enr-modal" onSubmit={submit}>
      <div className="form-row">
        <label className="l" htmlFor="enC">
          {t("Curso")}
        </label>
        <select className="input" id="enC" value={curso} onChange={(e) => setCurso(e.target.value)}>
          <option value="">{t("Selecciona un curso")}</option>
          {copts.map(([s, title]) => (
            <option key={s} value={s}>
              {title}
            </option>
          ))}
        </select>
      </div>

      <div className="form-row">
        <label className="l" htmlFor="enV">
          {t("Fecha de baja (opcional)")}
        </label>
        <input className="input" id="enV" type="date" value={venceEl} onChange={(e) => setVenceEl(e.target.value)} />
        <p className="ce-hint" style={{ marginTop: 6 }}>
          {t("Déjalo vacío para usar solo la fecha de cierre del curso (si tiene).")}
        </p>
      </div>

      <div className="form-row">
        <label className="l" htmlFor="enQ">
          {t("Estudiante")}
        </label>
        <div className="enr-search">
          <Icon name="search" />
          <input
            className="input"
            id="enQ"
            placeholder={t("Buscar estudiante...")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            autoComplete="off"
          />
          {filter ? (
            <button type="button" className="srch-clear" onClick={() => setFilter("")} aria-label={t("Limpiar búsqueda")}>
              <Icon name="x" />
            </button>
          ) : null}
        </div>
      </div>

      {picked.size ? (
        <div className="enr-chips" aria-label={t("Estudiantes seleccionados")}>
          {[...picked].map(([correo, guardado]) => {
            const nombre = guardado || byEmail.get(correo)?.nombre || correo;
            return (
              <span key={correo} className="enr-chip">
                {nombre}
                <button type="button" aria-label={`${t("Quitar")} ${nombre}`} onClick={() => toggle(correo)}>
                  <Icon name="x" />
                </button>
              </span>
            );
          })}
        </div>
      ) : null}

      <ApiStatus loading={students.loading && !students.data} error={students.error} onRetry={students.refetch} />

      <div className="enr-list" id="enL" data-lenis-prevent>
        {visible.map((s) => {
          const on = picked.has(s.correo);
          return (
            <label className={on ? "enr-item on" : "enr-item"} key={s.correo}>
              <input type="checkbox" name="es" checked={on} onChange={() => toggle(s.correo, s.nombre)} />
              <div>
                <b>{s.nombre}</b>
                <small>{s.correo}</small>
              </div>
            </label>
          );
        })}
        {students.data && !visible.length ? <p className="enr-empty">{t("No se encontraron estudiantes.")}</p> : null}
      </div>

      <div className="enr-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={closeModal}>
          {t("Cancelar")}
        </button>
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !curso || !picked.size}>
          {t("Inscribir ahora")}
          {picked.size > 1 ? ` (${picked.size})` : ""}
        </button>
      </div>
    </form>
  );
}

export const openEnroll = (correo?: string) => openModal({ title: "Inscripción manual", size: "sm", content: <EnrollForm preselect={correo} /> });

const readAsBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === "string" ? r.result : "");
    r.onerror = () => reject(new Error("No se pudo leer el archivo"));
    r.readAsDataURL(file);
  });

/* Importación automática por listado Excel (.xlsx) o CSV (K-09 + K-10). */
export function ImportEnrollForm() {
  const t = useT();
  const copts = useCourseOptions();
  const [curso, setCurso] = useState("");
  const [venceEl, setVenceEl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<EnrollmentImportResult | null>(null);
  const { busy, run } = useAction();

  /* Paso 1: validar (no escribe nada). Paso 2: aplicar solo las filas válidas. */
  const enviar = async (soloValidar: boolean) => {
    if (!curso) return toast("Selecciona un curso");
    if (!file) return toast("Selecciona un archivo .xlsx o .csv");
    const base64 = await readAsBase64(file);
    const body: EnrollmentImportRequest = {
      curso,
      ...(venceEl ? { venceEl } : {}),
      archivo: { nombre: file.name, base64 },
      soloValidar,
    };
    const r = await run(
      () => apiPost<EnrollmentImportResult>("/admin/inscripciones/importar", body),
      (res) => (soloValidar ? `Listado revisado: ${res.creados + res.existentes} válidos, ${res.errores} con error` : `Listado procesado: ${res.creados} creados, ${res.existentes} asignados`),
    );
    if (r) setResult(r);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void enviar(true);
  };

  const descargarProblemas = () => {
    if (!result) return;
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const filas = result.detalle.filter((d) => d.resultado === "error" || d.resultado === "ya_inscrito");
    const csv = ["Fila,Correo,Resultado,Motivo", ...filas.map((d) => [d.fila, esc(d.correo), d.resultado === "error" ? "Error" : "Omitido", esc(d.motivo ?? "")].join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "correos-con-problemas.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const validos = result ? result.creados + result.existentes : 0;
  const revisado = Boolean(result?.soloValidacion);

  return (
    <form className="modal-b" onSubmit={submit}>
      <p className="ce-hint" style={{ marginTop: 0, marginBottom: 14 }}>
        <Icon name="info" />{" "}
        {t("Sube un Excel (.xlsx) o CSV con columna de correo (y opcionalmente nombre). Si el usuario ya existe se le asigna el curso; si no existe se crea su cuenta y se prepara su correo de bienvenida.")}
      </p>
      <div className="form-row">
        <label className="l" htmlFor="impC">
          {t("Curso")}
        </label>
        <select className="input" id="impC" value={curso} onChange={(e) => setCurso(e.target.value)}>
          <option value="">{t("Selecciona un curso")}</option>
          {copts.map(([s, title]) => (
            <option key={s} value={s}>
              {title}
            </option>
          ))}
        </select>
      </div>
      <div className="form-row">
        <label className="l" htmlFor="impV">
          {t("Fecha de baja (opcional)")}
        </label>
        <input className="input" id="impV" type="date" value={venceEl} onChange={(e) => setVenceEl(e.target.value)} />
      </div>
      <div className="form-row">
        <label className="l" htmlFor="impF">
          {t("Archivo Excel (.xlsx) o CSV")}
        </label>
        <input
          className="input file"
          id="impF"
          type="file"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          onChange={(e) => {
            setFile(e.currentTarget.files?.[0] ?? null);
            setResult(null);
          }}
          onClick={() => setResult(null)}
        />
      </div>

      {result ? (
        <div className="panel" style={{ marginTop: 14, padding: 14 }}>
          <b style={{ display: "block", marginBottom: 8 }}>{t(revisado ? "Revisión del listado (aún no se aplicó nada)" : "Resultado de la carga")}</b>
          <div className="rows" style={{ marginBottom: 10 }}>
            <div>
              <span>{t(revisado ? "Cuentas nuevas por crear" : "Cuentas nuevas creadas")}</span>
              <b>{result.creados}</b>
            </div>
            <div>
              <span>{t(revisado ? "Existentes por asignar" : "Existentes asignados")}</span>
              <b>{result.existentes}</b>
            </div>
            <div>
              <span>{t("Omitidos")}</span>
              <b>{result.omitidos}</b>
            </div>
            <div>
              <span>{t("Errores")}</span>
              <b>{result.errores}</b>
            </div>
            {revisado ? null : (
              <div>
                <span>{t("Correos de bienvenida")}</span>
                <b>{result.correosBienvenida}</b>
              </div>
            )}
          </div>
          {result.detalle.some((d) => d.resultado === "error" || d.resultado === "ya_inscrito" || d.motivo) ? (
            <div style={{ fontSize: 12.5, maxHeight: 220, overflowY: "auto" }}>
              {result.detalle
                .filter((d) => d.resultado === "error" || d.resultado === "ya_inscrito" || d.motivo)
                .map((d) => (
                  <div key={`${d.fila}-${d.correo}`} style={{ color: d.resultado === "error" ? "#b42318" : d.resultado === "ya_inscrito" ? "#6b7280" : "#b54708" }}>
                    <b>{d.resultado === "error" ? "✖" : d.resultado === "ya_inscrito" ? "•" : "⚠"}</b> {t("Fila")} {d.fila} ({d.correo || "—"}): {t(d.motivo ?? "Error")}
                  </div>
                ))}
            </div>
          ) : null}
          {revisado ? (
            <p className="ce-hint" style={{ marginBottom: 0 }}>
              {validos > 0
                ? `Se aplicarán ${validos} correo(s) válido(s). Los marcados con ✖ no se aplicarán; corrígelos en el Excel y súbelos de nuevo.`
                : "No hay correos válidos para aplicar. Corrige el archivo y vuelve a validarlo."}
            </p>
          ) : null}
          {result.errores + result.omitidos > 0 ? (
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={descargarProblemas}>
              <Icon name="download" /> {t("Descargar correos con problemas (CSV)")}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="enr-foot" style={{ marginTop: 16 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={closeModal}>
          {t(result ? "Cerrar" : "Cancelar")}
        </button>
        {revisado && validos > 0 ? (
          <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => void enviar(false)}>
            <Icon name="upload" /> {`${t("Aplicar")} ${validos} ${t("válidos")}`}
          </button>
        ) : result ? null : (
          <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !curso || !file}>
            <Icon name="search" /> {t("Validar listado")}
          </button>
        )}
      </div>
    </form>
  );
}

export const openImportEnroll = () => openModal({ title: "Importar listado (Excel)", size: "md", content: <ImportEnrollForm /> });
