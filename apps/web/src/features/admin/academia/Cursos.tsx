/* Pestaña Cursos: estados, filtros, acciones en lote (APP.crsF, crsSel, crsAll, crsBulk) y examen de cada curso. */
import { useEffect, useState, type DragEvent, type KeyboardEvent } from "react";
import { Link } from "react-router";
import {
  type AdminCourseList,
  type AdminCourseRow,
  type CourseBulkRequest,
  type CourseKind,
  type CourseState,
  type CourseStateFilter,
  type DateRange,
  type EditorCourseDetail,
} from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { Price } from "../../../components/ProductCard";
import { ApiStatus } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiPost, apiPut } from "../../../lib/api";
import { cx } from "../../../lib/cx";
import { navigate } from "../../../state/session";
import { toast } from "../../../state/toasts";
import { confirmAction, CST_CLS, CSTATES, EmptyRow, FECHAS, FilterSelect, qs, SearchBox, StateTag, useAction, useAdminApi } from "../common";
import { rutaConstanciaRef } from "../constancias/ConstanciaRef";
import { openExamConfig } from "./Examenes";

const PILLS: Array<[CourseStateFilter, string]> = [
  ["todos", "Todos"],
  ["publicado", "Publicados"],
  ["borrador", "Borradores"],
  ["programado", "Programados"],
  ["privado", "Privados"],
  ["papelera", "Papelera"],
];

const BULK: Array<[string, CourseState, string]> = [
  ["publicar", "publicado", "Publicar"],
  ["borrador", "borrador", "Pasar a borrador"],
  ["privado", "privado", "Hacer privado"],
  ["papelera", "papelera", "Mover a la papelera"],
  ["restaurar", "borrador", "Restaurar de la papelera"],
];

export const editorHref = (r: Pick<AdminCourseRow, "key">) => `/admin/academia/editor/${r.key.slice(2)}/0/0`;
const rowHref = (r: AdminCourseRow) => (r.nuevo ? editorHref(r) : `/academia/curso/${r.slug}`);

const TIPOS: Array<["" | CourseKind, string]> = [
  ["", "Todos los tipos"],
  ["Diplomado", "Diplomados"],
  ["Curso", "Cursos"],
];

const rowKind = (r: AdminCourseRow): CourseKind => r.tipo ?? (r.oferta ? "Diplomado" : "Curso");

export function CursosTab() {
  const t = useT();
  const [st, setSt] = useState<CourseStateFilter>("todos");
  const [tipo, setTipo] = useState<"" | CourseKind>("");
  const [rango, setRango] = useState<DateRange>("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState("publicar");
  const all = useAdminApi<AdminCourseList>("/admin/cursos");
  const { data, loading, error, refetch } = useAdminApi<AdminCourseList>("/admin/cursos" + qs({ estado: st, tipo, q, rango }));
  const { busy, run } = useAction();
  const [localRows, setLocalRows] = useState<AdminCourseRow[] | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  useEffect(() => {
    setLocalRows(null);
  }, [data]);
  const rows = localRows ?? data?.items ?? [];
  const canReorder = st === "todos" && !rango && !q && rows.length > 1;
  /* Cambiar un filtro limpia la selección, como el demo. */
  const filter = (fn: () => void) => {
    fn();
    setSel(new Set());
  };
  const commitOrder = async (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= rows.length || to >= rows.length) return;
    const prev = rows;
    const next = [...rows];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    setLocalRows(next);
    const ok = await run(() => apiPut<{ ok: true; total: number }>("/admin/cursos/orden", { slugs: next.map((x) => x.slug) }), "Orden de cursos guardado");
    if (!ok) setLocalRows(prev);
  };
  const onDragStart = (idx: number) => (e: DragEvent<HTMLTableRowElement>) => {
    if (!canReorder || busy) {
      e.preventDefault();
      return;
    }
    setDragIdx(idx);
    setOverIdx(idx);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(idx));
  };
  const onDragOver = (idx: number) => (e: DragEvent<HTMLTableRowElement>) => {
    if (dragIdx === null || !canReorder) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (overIdx !== idx) setOverIdx(idx);
  };
  const onDrop = (idx: number) => (e: DragEvent<HTMLTableRowElement>) => {
    e.preventDefault();
    const from = dragIdx ?? Number(e.dataTransfer.getData("text/plain"));
    setDragIdx(null);
    setOverIdx(null);
    if (Number.isInteger(from) && from !== idx) void commitOrder(from, idx);
  };
  const onDragEnd = () => {
    setDragIdx(null);
    setOverIdx(null);
  };
  const onHandleKey = (idx: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!canReorder || busy) return;
    if (e.key === "ArrowUp" && idx > 0) {
      e.preventDefault();
      void commitOrder(idx, idx - 1);
    } else if (e.key === "ArrowDown" && idx < rows.length - 1) {
      e.preventDefault();
      void commitOrder(idx, idx + 1);
    }
  };
  const toggle = (key: string, on: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      if (on) n.add(key);
      else n.delete(key);
      return n;
    });
  const allOn = rows.length > 0 && rows.every((r) => sel.has(r.key));
  const apply = async () => {
    if (!sel.size) {
      toast("Selecciona al menos un curso");
      return;
    }
    /* QA 24/12/2026: quitar cursos del catálogo en lote (borrador, privado, papelera) se confirma antes. */
    const accion = BULK.find((b) => b[0] === bulk);
    if (accion && accion[0] !== "publicar" && accion[0] !== "restaurar") {
      confirmAction({
        title: accion[2],
        message: t("«{accion}» se aplica a {n} cursos. Dejan de verse en la academia para los médicos.")
          .replace("{accion}", t(accion[2]))
          .replace("{n}", String(sel.size)),
        confirm: accion[2],
        tone: "danger",
        onConfirm: aplicar,
      });
      return;
    }
    await aplicar();
  };
  const aplicar = async () => {
    const estado = BULK.find((b) => b[0] === bulk)?.[1] ?? "borrador";
    const body: CourseBulkRequest = { claves: [...sel], estado };
    const r = await run(
      () => apiPost<{ actualizados: number; omitidos: number }>("/admin/cursos/lote", body),
      (x) => (x.actualizados === 1 ? "1 curso actualizado" : `${x.actualizados} cursos actualizados`) + (x.omitidos ? ` · ${x.omitidos} sin publicar porque tienen pendientes` : ""),
    );
    if (r) setSel(new Set());
  };
  /* Un curso del catálogo se pasa al editor la primera vez que se edita; conserva slug, alumnos, avance y constancias. */
  const editCatalog = async (r: AdminCourseRow) => {
    const d = await run(() => apiPost<EditorCourseDetail>(`/admin/editor/desde-catalogo/${encodeURIComponent(r.slug)}`));
    if (d) navigate(editorHref({ key: "n:" + d.curso.id }));
  };

  return (
    <>
      <div className="pills" role="group" aria-label={t("Estado")}>
        {PILLS.map(([k, label]) => (
          <button key={k} type="button" className={st === k ? "on" : ""} aria-pressed={st === k} onClick={() => filter(() => setSt(k))}>
            {t(label)} <em>{data?.conteo[k] ?? all.data?.conteo[k] ?? 0}</em>
          </button>
        ))}
      </div>
      <div className="tool-row">
        <FilterSelect id="cf1" label="Tipo" value={tipo} options={TIPOS} onChange={(v) => filter(() => setTipo(v as "" | CourseKind))} />
        <FilterSelect id="cf2" label="Fecha" value={rango} options={FECHAS} onChange={(v) => filter(() => setRango(v as DateRange))} />
        <span className="grow" />
        <SearchBox value={q} placeholder="Buscar curso" onSearch={(v) => filter(() => setQ(v))} loading={loading && Boolean(data)} />
      </div>
      <div className="bulk">
        <label className="ce-chk">
          <input type="checkbox" checked={allOn} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.key)) : new Set())} />{" "}
          <span>
            {t("Seleccionar los")} {rows.length} {t("resultados")}
          </span>
        </label>
        <span className="bulk-n" aria-live="polite">
          {sel.size ? (sel.size === 1 ? t("1 seleccionado") : `${sel.size} ${t("seleccionados")}`) : t("Ninguno seleccionado")}
        </span>
        <span className="grow" />
        <label className="sr" htmlFor="cba">
          {t("Acción en lote")}
        </label>
        <select className="input" id="cba" value={bulk} onChange={(e) => setBulk(e.target.value)}>
          {BULK.map(([k, , label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-primary btn-sm" onClick={apply} disabled={busy}>
          {t("Aplicar")}
        </button>
      </div>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      <div className={loading && data ? "tbl-wrap is-loading" : "tbl-wrap"}>
        <table className="tbl">
          <thead>
            <tr>
              <th className="crs-drag-col" scope="col">
                <span className="sr">{t("Ordenar")}</span>
              </th>
              <th className="chk" scope="col">
                <span className="sr">{t("Seleccionar")}</span>
              </th>
              <th scope="col">{t("Curso")}</th>
              <th scope="col">{t("Tipo")}</th>
              <th scope="col">{t("Módulos")}</th>
              <th scope="col">{t("Lecciones")}</th>
              <th scope="col">{t("Precio")}</th>
              <th scope="col">{t("Fecha")}</th>
              <th scope="col">{t("Estado")}</th>
              <th scope="col">
                <span className="sr">{t("Acciones")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr
                key={r.key}
                draggable={canReorder && !busy}
                onDragStart={onDragStart(idx)}
                onDragOver={onDragOver(idx)}
                onDrop={onDrop(idx)}
                onDragEnd={onDragEnd}
                className={cx(
                  dragIdx === idx && "crs-dragging",
                  overIdx === idx && dragIdx !== null && dragIdx !== idx && (dragIdx > idx ? "crs-over-top" : "crs-over-bottom"),
                )}
              >
                <td className="crs-drag-col">
                  <button
                    type="button"
                    className="crs-handle"
                    disabled={!canReorder || busy}
                    title={canReorder ? t("Arrastra para ordenar (o usa flechas ↑ ↓)") : t("Quita los filtros para ordenar")}
                    aria-label={`${t("Mover curso")} · ${r.titulo}`}
                    onKeyDown={onHandleKey(idx)}
                  >
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <line x1="4" y1="7" x2="20" y2="7" />
                      <line x1="4" y1="12" x2="20" y2="12" />
                      <line x1="4" y1="17" x2="20" y2="17" />
                    </svg>
                  </button>
                </td>
                <td className="chk">
                  <input type="checkbox" aria-label={`${t("Seleccionar curso")} · ${r.titulo}`} checked={sel.has(r.key)} onChange={(e) => toggle(r.key, e.target.checked)} />
                </td>
                <td className="crs-titulo-col">
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {r.img ? (
                      <img
                        src={r.img}
                        alt=""
                        width={56}
                        height={36}
                        loading="lazy"
                        style={{ width: 56, height: 36, objectFit: "cover", borderRadius: 6, flex: "none", background: "var(--surface-alt)" }}
                        onError={(e) => e.currentTarget.remove()}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        style={{
                          width: 56,
                          height: 36,
                          borderRadius: 6,
                          flex: "none",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background: "var(--surface-alt)",
                          color: "var(--muted)",
                        }}
                      >
                        <Icon name="graduation-cap" />
                      </span>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <Link to={rowHref(r)}>
                        <b>{r.titulo}</b>
                      </Link>
                      <small style={{ display: "block", color: "var(--muted)" }}>
                        {r.autor ? r.autor : t("Autor sin capturar")}
                      </small>
                    </div>
                  </div>
                </td>
                <td className="nowrap">
                  <span className={cx("crs-kind", rowKind(r) === "Diplomado" && "is-dipl")}>{t(rowKind(r))}</span>
                </td>
                <td>{r.temas}</td>
                <td>{r.lecciones}</td>
                <td className="nowrap">
                  {r.oferta ? (
                    <span className="adm-price">
                      <Price amount={r.oferta} was={r.regular > r.oferta ? r.regular : undefined} />
                    </span>
                  ) : (
                    t("Gratuito")
                  )}
                </td>
                <td className="nowrap">{r.fecha}</td>
                <td>
                  <StateTag cls={CST_CLS[r.estado]}>{t(CSTATES[r.estado])}</StateTag>
                </td>
                <td className="crs-acc">
                  {r.nuevo ? (
                    <>
                      <Link className="mini" to={rowHref(r)}>
                        <Icon name="pencil" /> {t("Editar")}
                      </Link>{" "}
                      <Link className="mini" to={rutaConstanciaRef("cursos", r.slug)} aria-label={`${t("Constancia")} · ${r.titulo}`}>
                        <Icon name="award" /> {t("Constancia")}
                      </Link>
                    </>
                  ) : (
                    <>
                      <button type="button" className="mini" onClick={() => void editCatalog(r)} disabled={busy} aria-label={`${t("Editar")} · ${r.titulo}`}>
                        <Icon name="pencil" /> {t("Editar")}
                      </button>{" "}
                      <Link className="mini" to={rowHref(r)}>
                        <Icon name="eye" /> {t("Ver")}
                      </Link>{" "}
                      <button type="button" className="mini" onClick={() => openExamConfig(r.slug, r.titulo)} aria-label={`${t("Examen")} · ${r.titulo}`}>
                        <Icon name="settings" /> {t("Examen")}
                      </button>{" "}
                      <Link className="mini" to={rutaConstanciaRef("cursos", r.slug)} aria-label={`${t("Constancia")} · ${r.titulo}`}>
                        <Icon name="award" /> {t("Constancia")}
                      </Link>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {data && !rows.length ? <EmptyRow cols={10}>{t("No hay cursos con esos filtros.")}</EmptyRow> : null}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 12 }}>
        {t(
          "En la página pública de la Academia los Diplomados y los Cursos se muestran en secciones separadas respetando este orden. Filtra por Diplomados o Cursos para acomodar cada sección exactamente como se verá en la página.",
        )}
      </p>
      <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 12 }}>
        {t(
          "El precio se muestra en la página del curso como referencia; no se cobra en línea ni da acceso. El acceso lo da la inscripción aprobada. Un curso en borrador, privado o en la papelera deja de verse en la academia, pero los certificados que ya emitió se conservan.",
        )}
      </p>
    </>
  );
}
