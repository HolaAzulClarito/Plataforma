/* Piezas compartidas del administrador: refresco tras escrituras, etiquetas del LMS, selects de filtro, búsqueda,
   switch accesible, estado de curso y manejo de errores de la API. */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { CourseState, DateRange, EnrollmentState, ExamFeedback, ExamLayout, ExamOrder, GradeCalc } from "@kiron/shared";
import { COURSE_STATE_LABEL, DEMO_ROLE_HEADER, GRADE_CALC_LABEL } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { API_BASE, ApiError, useApi, type ApiState } from "../../lib/api";
import { esAuthReal } from "../../lib/authMode";
import { cx } from "../../lib/cx";
import { downloadText } from "../../lib/download";
import { createStore, useStore } from "../../state/createStore";
import { getSession } from "../../state/session";
import { toast } from "../../state/toasts";

/* Cada escritura llama bumpAdmin(): las lecturas hechas con useAdminApi se vuelven a pedir (contadores de la barra
   lateral, pestañas y tablas), como el route() del demo después de cada acción. */
const adminTick = createStore(0);
export const bumpAdmin = () => adminTick.set((n) => n + 1);

export function useAdminApi<T>(path: string | null): ApiState<T> {
  const res = useApi<T>(path);
  const tick = useStore(adminTick);
  const seen = useRef(tick);
  const { refetch } = res;
  useEffect(() => {
    if (seen.current === tick) return;
    seen.current = tick;
    refetch();
  }, [tick, refetch]);
  return res;
}

/* Arma una query omitiendo los valores vacíos. */
export const qs = (params: Record<string, string | number | undefined | null>): string => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? "?" + s : "";
};

const CAMPO_LABEL: Record<string, string> = {
  nombre: "nombre",
  correo: "correo",
  password: "contraseña",
  cedula: "cédula (solo números, hasta 8 dígitos)",
  siglas: "nivel (siglas)",
  telefono: "teléfono (10 a 15 dígitos)",
  titulo: "título",
  precio: "precio",
  slug: "dirección (slug)",
};

/* Muestra el mensaje de error de la API (ya viene en español) o uno genérico. Si llega "Datos inválidos" con `campos`, indica qué campo revisar. */
export function failToast(e: unknown, fallback = "No se pudo guardar. Intenta de nuevo."): void {
  if (e instanceof ApiError && e.message) {
    if (e.message === "Datos inválidos" && typeof e.body === "object" && e.body !== null && Array.isArray((e.body as { campos?: unknown }).campos)) {
      const campos = ((e.body as { campos: unknown[] }).campos)
        .filter((x): x is string => typeof x === "string" && x.length > 0)
        .map((k) => CAMPO_LABEL[k] ?? k);
      if (campos.length) {
        toast(`Revisa ${campos.length === 1 ? "el campo" : "los campos"}: ${campos.join(", ")}`);
        return;
      }
    }
    toast(e.message);
    return;
  }
  toast(fallback);
}

/* Ejecuta una escritura: marca ocupado, refresca las lecturas y avisa. Devuelve el resultado o undefined si falló. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, ok?: string | ((r: T) => string), fallback?: string): Promise<T | undefined> => {
    setBusy(true);
    try {
      const r = await fn();
      bumpAdmin();
      if (ok) toast(typeof ok === "function" ? ok(r) : ok);
      return r;
    } catch (e) {
      failToast(e, fallback);
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/* ---------- Etiquetas (las mismas del demo) ---------- */
export const CSTATES: Record<CourseState, string> = COURSE_STATE_LABEL;
export const CST_CLS: Record<CourseState, string> = { publicado: "st-ok", borrador: "st-draft", programado: "st-rev", privado: "st-draft", papelera: "st-draft" };
export const CALC: Record<GradeCalc, string> = GRADE_CALC_LABEL;
export const LAYOUT: Record<ExamLayout, string> = { una: "Una pregunta por pantalla", todas: "Todas las preguntas juntas" };
export const ORDEN: Record<ExamOrder, string> = { aleatorio: "Aleatorio", fijo: "Fijo" };
export const RETRO: Record<ExamFeedback, string> = { defecto: "Por defecto", revelar: "Revelar respuestas", reintentar: "Reintentar" };
export const EST: Record<EnrollmentState, [string, string]> = { approved: ["Aprobada", "st-ok"], pending: ["Pendiente", "st-rev"], cancelled: ["Cancelada", "st-draft"] };
export const FECHAS: Array<[DateRange, string]> = [["", "Cualquier fecha"], ["7", "Últimos 7 días"], ["30", "Últimos 30 días"], ["anio", "Este año"]];

export const attTxt = (u: number, m: number | null) => (m === null ? `${u} · sin límite` : `${u} de ${m}`);
export const initialsOf = (name: string) =>
  name
    .split(" ")
    .slice(-2)
    .map((x) => x[0] ?? "")
    .join("");

export function StateTag({ cls, children }: { cls: string; children: ReactNode }) {
  return <span className={cx("state", cls)}>{children}</span>;
}

/* Select de filtro con su etiqueta (sel() del demo). Las opciones se traducen salvo translate=false (datos). */
export function FilterSelect({
  id,
  label,
  value,
  options,
  onChange,
  translate = true,
}: {
  id: string;
  label: string;
  value: string;
  options: ReadonlyArray<readonly [string, string]>;
  onChange: (v: string) => void;
  translate?: boolean | ((value: string) => boolean);
}) {
  const t = useT();
  const tr = (v: string, txt: string) => ((typeof translate === "function" ? translate(v) : translate) ? t(txt) : txt);
  return (
    <>
      <label className="l" htmlFor={id}>
        {t(label)}
      </label>
      <select className="input" id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, txt]) => (
          <option key={v} value={v}>
            {tr(v, txt)}
          </option>
        ))}
      </select>
    </>
  );
}

/* Caja de búsqueda AJAX en vivo: busca automáticamente con debounce al escribir (sin obligar a pulsar un botón),
   limpia al instante al vaciar o pulsar × y permite Enter para disparar la búsqueda sin espera. */
export function SearchBox({
  value,
  placeholder,
  onSearch,
  loading = false,
  delay = 250,
}: {
  value: string;
  placeholder: string;
  onSearch: (q: string) => void;
  loading?: boolean;
  delay?: number;
}) {
  const t = useT();
  const [q, setQ] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const onSearchRef = useRef(onSearch);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSent = useRef(value);

  useEffect(() => {
    onSearchRef.current = onSearch;
  }, [onSearch]);

  useEffect(() => {
    if (value !== lastSent.current) {
      lastSent.current = value;
      setQ(value);
    }
  }, [value]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const emit = (next: string) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const trimmed = next.trim();
    if (trimmed === lastSent.current) return;
    lastSent.current = trimmed;
    onSearchRef.current(trimmed);
  };

  const handleChange = (next: string) => {
    setQ(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    const trimmed = next.trim();
    if (trimmed === lastSent.current) return;
    if (!trimmed) {
      emit("");
      return;
    }
    timerRef.current = setTimeout(() => emit(next), delay);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    emit(q);
  };

  const clear = () => {
    setQ("");
    emit("");
    inputRef.current?.focus();
  };

  return (
    <form className={cx("srch", loading && "is-loading")} onSubmit={submit} role="search">
      <span className="srch-ico" aria-hidden="true">
        {loading ? <span className="srch-spin" /> : <Icon name="search" />}
      </span>
      <input
        ref={inputRef}
        className="input"
        name="q"
        value={q}
        onChange={(e) => handleChange(e.target.value)}
        placeholder={t(placeholder)}
        aria-label={t(placeholder)}
        autoComplete="off"
      />
      {q ? (
        <button type="button" className="srch-clear" onClick={clear} aria-label={t("Limpiar búsqueda")}>
          <Icon name="x" />
        </button>
      ) : null}
    </form>
  );
}

/* Interruptor accesible (role=switch + aria-checked). label ya en español; se traduce aquí. */
export function Switch({ on, label, onToggle, disabled }: { on: boolean; label: string; onToggle: () => void; disabled?: boolean }) {
  const t = useT();
  return (
    <button type="button" className={cx("switch", on && "on")} role="switch" aria-checked={on} aria-label={t(label)} onClick={onToggle} disabled={disabled}>
      <i />
    </button>
  );
}

/* Barra de avance pequeña de las tablas. */
export function MiniProgress({ pct }: { pct: number }) {
  return (
    <>
      <div className="progress" style={{ width: 90 }} aria-hidden="true">
        <i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </div>
      <small style={{ color: "var(--muted)" }}>{pct}%</small>
    </>
  );
}

export function EmptyRow({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} style={{ color: "var(--muted)" }}>
        {children}
      </td>
    </tr>
  );
}

export const FILAS_POR_LOTE = 50;

/* Paginación por lotes en cliente para tablas grandes (Alumnos, Inscripciones, Calificaciones, Intentos). */
export function TablePager({
  total,
  page,
  pageSize = FILAS_POR_LOTE,
  onPage,
  label = "Paginación",
}: {
  total: number;
  page: number;
  pageSize?: number;
  onPage: (p: number) => void;
  label?: string;
}) {
  const t = useT();
  const paginas = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const safe = Math.min(Math.max(1, page), paginas);
  const desde = (safe - 1) * pageSize + 1;
  const hasta = Math.min(total, safe * pageSize);
  const num = (n: number) => n.toLocaleString("es-MX");
  const go = (p: number) => {
    onPage(p);
    document.getElementById("admin-main")?.scrollTo?.({ top: 0 });
  };
  return (
    <nav className="usr-pag" aria-label={t(label)}>
      <span>
        {t("Mostrando {a}–{b} de {total}")
          .replace("{a}", num(desde))
          .replace("{b}", num(hasta))
          .replace("{total}", num(total))}
      </span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={safe <= 1} onClick={() => go(safe - 1)}>
        <Icon name="chevron-left" /> {t("Anterior")}
      </button>
      <span className="usr-pg-n">{t("Página {n} de {total}").replace("{n}", num(safe)).replace("{total}", num(paginas))}</span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={safe >= paginas} onClick={() => go(safe + 1)}>
        {t("Siguiente")} <Icon name="chevron-right" />
      </button>
    </nav>
  );
}

/* Lee un archivo de imagen como data URL validando tipo y peso. Devuelve null y avisa si no cumple. */
export function readImage(file: File | undefined, types: RegExp, maxBytes: number, msgs: { type: string; size: string }): Promise<string | null> {
  return new Promise((resolve) => {
    if (!file) return resolve(null);
    if (!types.test(file.type)) {
      toast(msgs.type);
      return resolve(null);
    }
    if (file.size > maxBytes) {
      toast(msgs.size);
      return resolve(null);
    }
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === "string" ? r.result : null);
    r.onerror = () => resolve(null);
    r.readAsDataURL(file);
  });
}

/* La confirmación vive en components/Confirmar.tsx (también la usan el encabezado y el panel del médico). */
export { confirmAction } from "../../components/Confirmar";

/* Descarga un CSV que genera la API (tablero, reportes) con la sesión, igual que lib/api.ts: en demo con el rol simulado;
   con sesión real solo con la cookie (credentials: "include") y sin X-Demo-Role. */
export async function downloadApiCsv(path: string, name: string): Promise<boolean> {
  const headers: Record<string, string> = { Accept: "text/csv" };
  const role = getSession().role;
  if (role && !esAuthReal()) headers[DEMO_ROLE_HEADER] = role;
  try {
    const res = await fetch(API_BASE + path, { headers, credentials: "include" });
    if (!res.ok) {
      const msg = ((await res.json().catch(() => null)) as { error?: unknown } | null)?.error;
      throw new ApiError(typeof msg === "string" && msg ? msg : `Error ${res.status}`, res.status);
    }
    downloadText(name, await res.text(), "text/csv;charset=utf-8");
    return true;
  } catch (e) {
    failToast(e, "No se pudo descargar el archivo. Intenta de nuevo.");
    return false;
  }
}

/* Descarga un archivo binario generado por la API (p. ej. Excel .xlsx) con la misma sesión y manejo de errores. */
export async function downloadApiBinary(path: string, name: string, accept: string): Promise<boolean> {
  const headers: Record<string, string> = { Accept: accept };
  const role = getSession().role;
  if (role && !esAuthReal()) headers[DEMO_ROLE_HEADER] = role;
  try {
    const res = await fetch(API_BASE + path, { headers, credentials: "include" });
    if (!res.ok) {
      const msg = ((await res.json().catch(() => null)) as { error?: unknown } | null)?.error;
      throw new ApiError(typeof msg === "string" && msg ? msg : `Error ${res.status}`, res.status);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch (e) {
    failToast(e, "No se pudo descargar el archivo. Intenta de nuevo.");
    return false;
  }
}

export type DateRangeFilterValue = {
  mes: string;
  desde: string;
  hasta: string;
};

/* Filtro reutilizable por mes o rango de fechas (Desde / Hasta) para Tablero (K-41) y Reportes (K-42). */
export function DateRangeBar({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string;
  value: DateRangeFilterValue;
  onChange: (next: DateRangeFilterValue) => void;
}) {
  const t = useT();
  const hasAny = Boolean(value.mes || value.desde || value.hasta);
  const invalid = Boolean(value.desde && value.hasta && value.desde > value.hasta);
  return (
    <div className="tool-row" style={{ marginBottom: 18 }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <label className="l" htmlFor={`${idPrefix}Mes`} style={{ margin: 0, fontSize: 13 }}>
          {t("Mes")}
        </label>
        <input
          className="input"
          id={`${idPrefix}Mes`}
          type="month"
          value={value.mes}
          onChange={(e) => onChange({ mes: e.target.value, desde: "", hasta: "" })}
          style={{ width: "auto" }}
        />
      </div>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <label className="l" htmlFor={`${idPrefix}Desde`} style={{ margin: 0, fontSize: 13 }}>
          {t("Desde")}
        </label>
        <input
          className="input"
          id={`${idPrefix}Desde`}
          type="date"
          value={value.desde}
          onChange={(e) => onChange({ mes: "", desde: e.target.value, hasta: value.hasta })}
          style={{ width: "auto" }}
        />
      </div>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <label className="l" htmlFor={`${idPrefix}Hasta`} style={{ margin: 0, fontSize: 13 }}>
          {t("Hasta")}
        </label>
        <input
          className="input"
          id={`${idPrefix}Hasta`}
          type="date"
          value={value.hasta}
          onChange={(e) => onChange({ mes: "", desde: value.desde, hasta: e.target.value })}
          style={{ width: "auto" }}
        />
      </div>
      {hasAny ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ mes: "", desde: "", hasta: "" })}>
          <Icon name="x" /> {t("Limpiar fechas")}
        </button>
      ) : null}
      {invalid ? (
        <span role="alert" style={{ color: "#b42318", fontSize: 13 }}>
          {t("La fecha inicial no puede ser posterior a la final")}
        </span>
      ) : null}
    </div>
  );
}

/* Copia el valor de un campo de solo lectura (APP.copy del demo). */
export async function copyText(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    /* Sin permiso de portapapeles: el campo queda seleccionado para copiar a mano. */
  }
  toast("Copiado");
}
