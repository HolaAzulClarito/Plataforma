/* Quién es cada alumno en la administración de la academia. En demo, `u` es el nombre y el correo sale de los alumnos de
   ejemplo. Con cuentas reales, `u` es el id de la cuenta: nombre, correo y registro salen de public.admin_personas. Nunca se
   muestra el id: sin nombre en el perfil se muestra el correo. */
import { sql } from "drizzle-orm";
import { normalize } from "@kiron/shared";
import { withDb } from "../../lib/db";
import { esCuentaId } from "../../lib/usuario";
import { db } from "../../store";
import { academiaPersistente, marcaAcademia } from "./persistencia";

export interface Persona {
  u: string;
  nombre: string;
  correo: string;
  /* DD/MM/AAAA */
  registro: string;
}

export const SIN_NOMBRE = "Sin nombre registrado";

/* Cuentas que se ofrecen en Alumnos y en la inscripción manual, además de las que ya tienen cursos; el resto, con la búsqueda. */
export const ALUMNOS_RECIENTES = 200;

interface FilaPersona {
  cuenta_id: string;
  correo: string | null;
  nombre: string | null;
  registrado_en: unknown;
}

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

const FECHA_MX = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", day: "2-digit", month: "2-digit", year: "numeric" });
const aPersona = (f: FilaPersona): Persona => ({
  u: f.cuenta_id,
  nombre: f.nombre?.trim() || f.correo || SIN_NOMBRE,
  correo: f.correo ?? "",
  registro: f.registrado_en ? FECHA_MX.format(f.registrado_en instanceof Date ? f.registrado_en : new Date(String(f.registrado_en))) : "",
});

const consultar = async (cuentas: string[], correos: string[]): Promise<Persona[]> =>
  withDb(async (base) =>
    filas<FilaPersona>(
      await base.execute(sql`select cuenta_id::text as cuenta_id, correo, nombre, registrado_en from public.admin_personas(
        ${marcaAcademia()}::text,
        array(select jsonb_array_elements_text(${JSON.stringify(cuentas)}::text::jsonb)::uuid),
        array(select jsonb_array_elements_text(${JSON.stringify(correos)}::text::jsonb)))`),
    ).map(aPersona),
  );

/* Caché en memoria de nombres/correos por cuenta (5 min) para no consultar 4,700+ UUIDs a Supabase en cada clic del Admin. */
const PERSONA_TTL_MS = 5 * 60_000;
const personaCache = new Map<string, { value: Persona; at: number }>();

export const invalidarCachePersonas = (cuentaId?: string): void => {
  if (!cuentaId) {
    personaCache.clear();
    return;
  }
  for (const k of personaCache.keys()) if (k.endsWith(`|${cuentaId}`)) personaCache.delete(k);
};

export const personasDe = async (us: Iterable<string>): Promise<Map<string, Persona>> => {
  const ids = [...new Set(us)];
  const cuentas = ids.filter(esCuentaId);
  const m = new Map<string, Persona>();
  if (cuentas.length && academiaPersistente()) {
    const marca = marcaAcademia();
    const now = Date.now();
    const faltantes: string[] = [];
    for (const id of cuentas) {
      const hit = personaCache.get(`${marca}|${id}`);
      if (hit && now - hit.at < PERSONA_TTL_MS) m.set(id, hit.value);
      else faltantes.push(id);
    }
    if (faltantes.length) {
      const reales = await consultar(faltantes, []);
      for (const p of reales) {
        personaCache.set(`${marca}|${p.u}`, { value: p, at: now });
        m.set(p.u, p);
      }
    }
  }
  const ejemplos = new Map(db().alumnos.map((a) => [a.nombre, a]));
  for (const u of ids)
    if (!m.has(u)) m.set(u, { u, nombre: esCuentaId(u) ? SIN_NOMBRE : u, correo: ejemplos.get(u)?.correo ?? "", registro: ejemplos.get(u)?.registro ?? "" });
  return m;
};

/* Agrega nombre y correo a filas que traen `u`. */
export const conPersona = async <T extends { u: string }>(rows: T[]): Promise<(T & { nombre: string; correo: string })[]> => {
  const m = await personasDe(rows.map((r) => r.u));
  return rows.map((r) => ({ ...r, nombre: m.get(r.u)!.nombre, correo: m.get(r.u)!.correo }));
};

/* ¿La búsqueda está en el nombre o el correo? */
export const coincide = (p: { nombre: string; correo: string }, q: string): boolean => !q || normalize(`${p.nombre} ${p.correo}`).includes(normalize(q));

export const personasPorCorreo = async (correos: string[]): Promise<Persona[]> => {
  const buscados = [...new Set(correos.map((c) => c.trim().toLowerCase()))];
  if (academiaPersistente()) return consultar([], buscados);
  return db().alumnos.filter((a) => buscados.includes(a.correo.toLowerCase())).map((a) => ({ u: a.nombre, ...a }));
};

/* Alumnos para la lista: en demo, todos los de ejemplo; con cuentas reales, quienes tienen alguna inscripción y las cuentas
   más recientes (o las que coinciden con la búsqueda). */
export const listaAlumnos = async (q: string): Promise<Persona[]> => {
  if (!academiaPersistente()) return db().alumnos.map((a) => ({ u: a.nombre, ...a }));
  const inscritos = await personasDe(db().inscripciones.map((e) => e.u));
  const recientes = await withDb(async (base) =>
    filas<FilaPersona>(
      await base.execute(
        sql`select cuenta_id::text as cuenta_id, correo, nombre, registrado_en from public.admin_usuarios(${marcaAcademia()}::text, ${q.trim() || null}::text, null, 'medicos', ${ALUMNOS_RECIENTES}::int, 0)`,
      ),
    ).map(aPersona),
  );
  return [...new Map([...inscritos.values(), ...recientes].map((p) => [p.u, p])).values()];
};
