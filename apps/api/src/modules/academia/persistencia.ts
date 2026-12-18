/* Academia persistente (ADR-012, 20261225000000_academia_persistente.sql).
   Los módulos de la academia (inscripciones, progreso, exámenes, Club MVZ) trabajan sobre el store en memoria. Con sesión
   real y base de datos, public.academia_registros es la fuente de verdad de lo que toca a cuentas reales:
   - cargarAcademia(): la primera petición carga los registros de la marca en memoria (una vez por proceso).
   - guardarAcademia(): después de cada petición se compara la memoria con lo último guardado y se escribe solo lo que
     cambió (alta, cambio o baja). Así ningún camino de escritura se queda sin guardar.
   Supone una sola instancia de la API (Render): dos instancias no verían los cambios de la otra hasta reiniciar.
   Los datos de ejemplo (alumnos con nombre en vez de id de cuenta) nunca se guardan. */
import type { MiddlewareHandler } from "hono";
import { sql } from "drizzle-orm";
import type { AttemptRequest, CertificateKind, Enrollment } from "@kiron/shared";
import { env, type Env } from "../../env";
import { withDb } from "../../lib/db";
import { esCuentaId } from "../../lib/usuario";
import { db, type AttemptRecord, type DemoState, type ProgressRecord } from "../../store";
import { invalidarCachePersonas } from "./personas";

type Marca = Env["MARCA"];

export interface OpcionesPersistencia {
  persistente: () => boolean;
  marca?: Marca;
}

let opciones: OpcionesPersistencia = { persistente: () => false };
export const configurarPersistencia = (o: OpcionesPersistencia): void => {
  opciones = o;
};
export const academiaPersistente = (): boolean => opciones.persistente();
const marcaDe = (): Marca => opciones.marca ?? env.MARCA;
export const marcaAcademia = marcaDe;

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

/* ---------- Colecciones ---------- */
export type Coleccion = "inscripciones" | "avance" | "intentos" | "solicitudes" | "extra" | "puntos" | "movimientos" | "canjeados";
interface Registro {
  coleccion: Coleccion;
  clave: string;
  cuenta: string;
  datos: unknown;
}

const sinU = <T extends { u: string }>({ u: _u, ...resto }: T): Omit<T, "u"> => resto;

/* Lo que hay en memoria de cuentas reales, como registros. */
function extraer(s: DemoState): Registro[] {
  const out: Registro[] = [];
  const real = (u: string) => esCuentaId(u);
  for (const e of s.inscripciones) if (real(e.u)) out.push({ coleccion: "inscripciones", clave: `${e.u}|${e.s}`, cuenta: e.u, datos: sinU(e) });
  for (const p of s.avance) if (real(p.u)) out.push({ coleccion: "avance", clave: `${p.u}|${p.s}`, cuenta: p.u, datos: sinU(p) });
  for (const a of s.intentos) if (real(a.u)) out.push({ coleccion: "intentos", clave: String(a.id), cuenta: a.u, datos: sinU(a) });
  for (const r of s.solicitudes) if (real(r.u)) out.push({ coleccion: "solicitudes", clave: String(r.id), cuenta: r.u, datos: sinU(r) });
  for (const [k, n] of Object.entries(s.extra)) {
    const u = k.slice(0, k.indexOf("|"));
    if (real(u)) out.push({ coleccion: "extra", clave: k, cuenta: u, datos: { n } });
  }
  for (const [u, n] of Object.entries(s.puntos)) if (real(u)) out.push({ coleccion: "puntos", clave: u, cuenta: u, datos: { n } });
  const porCuenta = <T extends { u: string }>(lista: T[]) => {
    const m = new Map<string, Array<Omit<T, "u">>>();
    for (const x of lista) if (real(x.u)) m.set(x.u, [...(m.get(x.u) ?? []), sinU(x)]);
    return m;
  };
  for (const [u, lista] of porCuenta(s.movimientos)) out.push({ coleccion: "movimientos", clave: u, cuenta: u, datos: lista });
  for (const [u, lista] of porCuenta(s.canjeados)) out.push({ coleccion: "canjeados", clave: u, cuenta: u, datos: lista.map((c) => c.premio) });
  return out;
}

/* Registros guardados -> memoria (indexado con Sets para evitar O(N²) con miles de registros). */
function aplicar(s: DemoState, regs: Registro[]): void {
  const enrKeys = new Set(s.inscripciones.map((e) => `${e.u}|${e.s}`));
  const avKeys = new Set(s.avance.map((p) => `${p.u}|${p.s}`));
  const attIds = new Set(s.intentos.map((a) => a.id));
  const reqIds = new Set(s.solicitudes.map((x) => x.id));
  for (const r of regs) {
    const u = r.cuenta;
    const d = r.datos as Record<string, unknown>;
    switch (r.coleccion) {
      case "inscripciones": {
        const k = `${u}|${String(d.s)}`;
        if (!enrKeys.has(k)) {
          enrKeys.add(k);
          s.inscripciones.push({ ...(d as unknown as Omit<Enrollment, "u">), u });
        }
        break;
      }
      case "avance": {
        const k = `${u}|${String(d.s)}`;
        if (!avKeys.has(k)) {
          avKeys.add(k);
          s.avance.push({ ...(d as unknown as Omit<ProgressRecord, "u">), u });
        }
        break;
      }
      case "intentos": {
        const id = Number(d.id);
        if (!attIds.has(id)) {
          attIds.add(id);
          s.intentos.push({ ...(d as unknown as Omit<AttemptRecord, "u">), u });
        }
        break;
      }
      case "solicitudes": {
        const id = Number(d.id);
        if (!reqIds.has(id)) {
          reqIds.add(id);
          s.solicitudes.push({ ...(d as unknown as Omit<AttemptRequest, "u">), u });
        }
        break;
      }
      case "extra":
        s.extra[r.clave] = Number(d.n) || 0;
        break;
      case "puntos":
        s.puntos[u] = Number(d.n) || 0;
        break;
      case "movimientos":
        s.movimientos = [...s.movimientos.filter((m) => m.u !== u), ...(r.datos as Array<Omit<DemoState["movimientos"][number], "u">>).map((m) => ({ ...m, u }))];
        break;
      case "canjeados":
        s.canjeados = [...s.canjeados.filter((c) => c.u !== u), ...(r.datos as string[]).map((premio) => ({ u, premio }))];
        break;
    }
  }
}

const llave = (r: Pick<Registro, "coleccion" | "clave">) => `${r.coleccion}:${r.clave}`;

/* ---------- Carga y guardado ---------- */
let carga: Promise<void> | null = null;
/* Lo último guardado: llave -> JSON. null = todavía no se carga (no se guarda nada para no borrar lo que no se leyó). */
let guardado: Map<string, string> | null = null;
let cola: Promise<unknown> = Promise.resolve();

/* Solo pruebas: simula un reinicio del proceso. */
export const reiniciarPersistencia = (): void => {
  carga = null;
  guardado = null;
  cola = Promise.resolve();
  invalidarCachePersonas();
};

/* Con cuentas reales, los alumnos de ejemplo no aparecen en la administración ni en los reportes. */
function quitarEjemplos(s: DemoState): void {
  const real = <T extends { u: string }>(l: T[]) => l.filter((x) => esCuentaId(x.u));
  s.alumnos = [];
  s.inscripciones = real(s.inscripciones);
  s.avance = real(s.avance);
  s.intentos = real(s.intentos);
  s.solicitudes = real(s.solicitudes);
  s.movimientos = real(s.movimientos);
  s.canjeados = real(s.canjeados);
  s.constancias = real(s.constancias);
  for (const k of Object.keys(s.puntos)) if (!esCuentaId(k)) delete s.puntos[k];
  for (const k of Object.keys(s.extra)) if (!esCuentaId(k.slice(0, k.indexOf("|")))) delete s.extra[k];
}

export function cargarAcademia(): Promise<void> {
  carga ??= (async () => {
    const marca = marcaDe();
    const [regs, certs] = await withDb(async (base) => [
      filas<{ coleccion: Coleccion; clave: string; cuenta_id: string; datos: unknown }>(
        await base.execute(sql`select coleccion, clave, cuenta_id::text as cuenta_id, datos from public.academia_registros where marca = ${marca}`),
      ),
      /* Constancias de curso emitidas en la plataforma: la academia revisa en memoria si ya se emitió. */
      filas<{ folio: string; cuenta_id: string; tipo: CertificateKind; ref: string; titulo: string; fecha: string; plantilla: string | null }>(
        await base.execute(sql`select folio, cuenta_id::text as cuenta_id, tipo, ref, titulo, to_char(fecha, 'DD/MM/YYYY') as fecha, plantilla
          from public.constancias where marca = ${marca} and origen = 'academia' and cuenta_id is not null`),
      ),
    ]);
    const s = db();
    quitarEjemplos(s);
    aplicar(
      s,
      regs.map((r) => ({ coleccion: r.coleccion, clave: r.clave, cuenta: r.cuenta_id, datos: r.datos })),
    );
    for (const c of certs)
      if (!s.constancias.some((x) => x.folio === c.folio))
        s.constancias.push({ folio: c.folio, u: c.cuenta_id, tipo: c.tipo, ref: c.ref, titulo: c.titulo, fecha: c.fecha, origen: "academia", plantilla: c.plantilla });
    guardado = new Map(extraer(s).map((r) => [llave(r), JSON.stringify(r.datos)]));
  })().catch((e: unknown) => {
    carga = null;
    throw e;
  });
  return carga;
}

/* Escribe lo que cambió desde el último guardado. Una escritura a la vez. Devuelve cuántos registros escribió o borró. */
export function guardarAcademia(): Promise<number> {
  const tarea = cola.then(async () => {
    if (!guardado) return 0;
    const antes = guardado;
    const actual = extraer(db());
    const cambios = actual.filter((r) => antes.get(llave(r)) !== JSON.stringify(r.datos));
    const vigentes = new Set(actual.map(llave));
    const bajas = [...antes.keys()].filter((k) => !vigentes.has(k)).map((k) => ({ coleccion: k.slice(0, k.indexOf(":")), clave: k.slice(k.indexOf(":") + 1) }));
    if (!cambios.length && !bajas.length) return 0;
    const marca = marcaDe();
    await withDb(async (base) => {
      if (cambios.length)
        await base.execute(sql`insert into public.academia_registros (marca, coleccion, clave, cuenta_id, datos)
          select ${marca}, x.coleccion, x.clave, x.cuenta_id::uuid, x.datos
            from jsonb_to_recordset(${JSON.stringify(cambios.map((r) => ({ coleccion: r.coleccion, clave: r.clave, cuenta_id: r.cuenta, datos: r.datos })))}::text::jsonb)
              as x(coleccion text, clave text, cuenta_id text, datos jsonb)
          on conflict (marca, coleccion, clave) do update set datos = excluded.datos, cuenta_id = excluded.cuenta_id, actualizado_en = now()`);
      if (bajas.length)
        await base.execute(sql`delete from public.academia_registros r
          using jsonb_to_recordset(${JSON.stringify(bajas)}::text::jsonb) as x(coleccion text, clave text)
          where r.marca = ${marca} and r.coleccion = x.coleccion and r.clave = x.clave`);
    });
    for (const r of cambios) antes.set(llave(r), JSON.stringify(r.datos));
    for (const b of bajas) antes.delete(`${b.coleccion}:${b.clave}`);
    return cambios.length + bajas.length;
  });
  cola = tarea.catch(() => undefined);
  return tarea;
}

/* Cuenta borrada (H-024): sus registros se borran en cascada en la base; aquí se quitan de la memoria y de lo guardado. */
export function olvidarCuenta(cuentaId: string): void {
  const s = db();
  s.inscripciones = s.inscripciones.filter((x) => x.u !== cuentaId);
  s.avance = s.avance.filter((x) => x.u !== cuentaId);
  s.intentos = s.intentos.filter((x) => x.u !== cuentaId);
  s.solicitudes = s.solicitudes.filter((x) => x.u !== cuentaId);
  s.movimientos = s.movimientos.filter((x) => x.u !== cuentaId);
  s.canjeados = s.canjeados.filter((x) => x.u !== cuentaId);
  s.constancias = s.constancias.filter((x) => x.u !== cuentaId);
  delete s.puntos[cuentaId];
  for (const k of Object.keys(s.extra)) if (k.startsWith(`${cuentaId}|`)) delete s.extra[k];
  if (guardado) for (const k of [...guardado.keys()]) if (k.includes(cuentaId)) guardado.delete(k);
}

/* El perfil de la cuenta en esta marca se borró: se borra también su academia de la marca. */
export async function borrarAcademiaDeCuenta(cuentaId: string): Promise<void> {
  olvidarCuenta(cuentaId);
  if (!academiaPersistente()) return;
  await withDb(async (base) => base.execute(sql`delete from public.academia_registros where marca = ${marcaDe()} and cuenta_id = ${cuentaId}::uuid`));
}

/* ---------- Constancia de curso ---------- */
export async function emitirConstanciaCursoBase(cuentaId: string, tipo: CertificateKind, ref: string, titulo: string, ahora: Date): Promise<{ folio: string; plantilla: string | null; fecha: string }> {
  const [r] = await withDb(async (base) =>
    filas<{ folio: string; plantilla: string | null; fecha: string }>(
      await base.execute(
        sql`select folio, plantilla, fecha from public.emitir_constancia_curso(${marcaDe()}::text, ${cuentaId}::uuid, ${tipo}::text, ${ref}::text, ${titulo}::text, ${ahora.toISOString()}::timestamptz)`,
      ),
    ),
  );
  if (!r) throw new Error("constancia de curso no emitida");
  return r;
}

/* ---------- Middleware ---------- */
const SIN_CARGA = "No pudimos cargar tu avance. Intenta de nuevo en unos minutos.";
const SIN_GUARDAR = "No se pudo guardar. Intenta de nuevo.";

/* Carga antes de la petición y guarda lo que cambió después. Si no se pudo guardar una escritura, responde 503 (lo que
   quedó en memoria se vuelve a intentar guardar en la siguiente petición). */
export const persistenciaAcademia: MiddlewareHandler = async (c, next) => {
  if (!academiaPersistente()) return next();
  try {
    await cargarAcademia();
  } catch (e) {
    console.error("academia: no se cargó de la base", e instanceof Error ? e.message : e);
    return c.json({ error: SIN_CARGA }, 503);
  }
  await next();
  try {
    await guardarAcademia();
  } catch (e) {
    console.error("academia: no se guardó en la base", e instanceof Error ? e.message : e);
    if (c.req.method !== "GET") c.res = c.json({ error: SIN_GUARDAR }, 503);
  }
};
