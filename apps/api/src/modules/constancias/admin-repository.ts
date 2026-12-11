/* Constancias en el administrador, en Postgres (20261224000000_admin_constancias.sql). Solo con sesión real y base de datos. */
import { sql } from "drizzle-orm";
import { CAJA_NOMBRE_INICIAL, type CajaNombre, type GrupoConstancias, type TipoDiseno } from "@kiron/shared";
import { withDb } from "../../lib/db";

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

const tipoDe = (g: GrupoConstancias) => (g === "webinars" ? sql`c.tipo = 'webinar'` : sql`c.tipo in ('curso', 'diplomado')`);

export interface FilaEmitida {
  folio: string;
  tipo: "curso" | "diplomado" | "webinar";
  ref: string;
  titulo: string;
  fecha: string;
  plantilla: string | null;
  nombre: string | null;
  correo: string | null;
  total: number | string;
}

export async function emitidas(marca: string, g: GrupoConstancias, buscar: string | null, ref: string | null, limite: number, desde: number): Promise<FilaEmitida[]> {
  return withDb(async (db) =>
    filas<FilaEmitida>(
      await db.execute(sql`select folio, tipo, ref, titulo, to_char(fecha, 'DD/MM/YYYY') as fecha, plantilla, nombre, correo, total
        from public.admin_constancias(${marca}::text, ${g}::text, ${buscar}::text, ${ref}::text, ${limite}::int, ${desde}::int)`),
    ),
  );
}

export interface FilaOpcion {
  ref: string;
  titulo: string;
  diseno: string | null;
  vertical: string | null;
  emitidas: number | string;
}

/* Cursos (academia_cursos) o webinars de la marca, más los que solo tienen constancias emitidas (migradas). */
export async function opciones(marca: string, g: GrupoConstancias): Promise<FilaOpcion[]> {
  const asignables =
    g === "webinars"
      ? sql`select w.slug as ref, w.titulo, w.plantilla_constancia as diseno, w.plantilla_constancia_vertical as vertical
             from public.webinars w where w.marca = ${marca}`
      : sql`select ac.slug as ref, ac.titulo, ac.plantilla_constancia as diseno, ac.plantilla_constancia_vertical as vertical
             from public.academia_cursos ac
             where ac.marca = ${marca} and ac.estado <> 'papelera'`;
  return withDb(async (db) =>
    filas<FilaOpcion>(
      await db.execute(sql`with r as (${asignables}),
          e as (select c.ref, max(c.titulo) as titulo, count(*) as n from public.constancias c
                 where (c.marca = ${marca} or c.marca is null) and ${tipoDe(g)} group by c.ref)
        select coalesce(r.ref, e.ref) as ref, coalesce(r.titulo, e.titulo) as titulo, r.diseno, r.vertical, coalesce(e.n, 0) as emitidas
          from r full join e on e.ref = r.ref
         order by 2, 1`),
    ),
  );
}

/* Constancias emitidas por diseño y curso o webinar. */
export async function usoDisenos(marca: string, g: GrupoConstancias): Promise<Array<{ plantilla: string; ref: string; n: number | string }>> {
  return withDb(async (db) =>
    filas<{ plantilla: string; ref: string; n: number | string }>(
      await db.execute(sql`select c.plantilla, c.ref, count(*) as n from public.constancias c
        where (c.marca = ${marca} or c.marca is null) and ${tipoDe(g)} and c.plantilla is not null
        group by c.plantilla, c.ref`),
    ),
  );
}

export interface FilaDiseno {
  clave: string;
  nombre: string;
  tipo: TipoDiseno;
  imagen_ruta: string;
  ancho: number;
  alto: number;
  nombre_x: number;
  nombre_y: number;
  nombre_ancho: number;
  nombre_tam: number;
  nombre_peso: number;
  nombre_color: string;
}

const COLUMNAS = sql`clave, nombre, tipo, imagen_ruta, ancho, alto, nombre_x::float8 as nombre_x, nombre_y::float8 as nombre_y,
  nombre_ancho::float8 as nombre_ancho, nombre_tam::float8 as nombre_tam, nombre_peso, nombre_color`;

export async function disenos(marca: string, tipo: TipoDiseno): Promise<FilaDiseno[]> {
  return withDb(async (db) =>
    filas<FilaDiseno>(
      await db.execute(sql`select ${COLUMNAS} from public.plantillas_constancia
        where marca = ${marca} and tipo = ${tipo} order by creada_en desc, nombre, clave`),
    ),
  );
}

export async function diseno(marca: string, clave: string): Promise<FilaDiseno | null> {
  const [d] = await withDb(async (db) =>
    filas<FilaDiseno>(await db.execute(sql`select ${COLUMNAS} from public.plantillas_constancia where marca = ${marca} and clave = ${clave}`)),
  );
  return d ?? null;
}

export async function altaDiseno(
  marca: string,
  d: { clave: string; nombre: string; tipo: TipoDiseno; ruta: string; ancho: number; alto: number },
): Promise<void> {
  const c = CAJA_NOMBRE_INICIAL;
  await withDb(async (db) =>
    db.execute(sql`insert into public.plantillas_constancia
        (marca, clave, nombre, tipo, imagen_ruta, ancho, alto, nombre_x, nombre_y, nombre_ancho, nombre_tam, nombre_peso, nombre_color)
      values (${marca}, ${d.clave}, ${d.nombre}, ${d.tipo}, ${d.ruta}, ${d.ancho}, ${d.alto}, ${c.x}, ${c.y}, ${c.w}, ${c.tam}, ${c.peso}, ${c.color})`),
  );
}

/* Cambia nombre y/o caja del nombre. false si el diseño no existe. */
export async function editarDiseno(marca: string, clave: string, nombre: string | null, caja: Partial<CajaNombre>): Promise<boolean> {
  const r = await withDb(async (db) =>
    filas<{ clave: string }>(
      await db.execute(sql`update public.plantillas_constancia set
          nombre = coalesce(${nombre}::text, nombre),
          nombre_x = coalesce(${caja.x ?? null}::numeric, nombre_x),
          nombre_y = coalesce(${caja.y ?? null}::numeric, nombre_y),
          nombre_ancho = coalesce(${caja.w ?? null}::numeric, nombre_ancho),
          nombre_tam = coalesce(${caja.tam ?? null}::numeric, nombre_tam),
          nombre_peso = coalesce(${caja.peso ?? null}::int, nombre_peso),
          nombre_color = coalesce(${caja.color ?? null}::text, nombre_color)
        where marca = ${marca} and clave = ${clave}
        returning clave`),
    ),
  );
  return r.length > 0;
}

export async function asignar(marca: string, g: GrupoConstancias, clave: string, refs: string[]): Promise<number> {
  const [r] = await withDb(async (db) =>
    filas<{ n: number }>(
      await db.execute(sql`select public.admin_asignar_diseno_constancia(${marca}::text, ${g}::text, ${clave}::text, array(select jsonb_array_elements_text(${JSON.stringify(refs)}::text::jsonb))) as n`),
    ),
  );
  return Number(r?.n ?? 0);
}

/* Plantilla nueva de un curso o webinar (20261228000000_reemplazar_plantilla_constancia.sql): la deja asignada y se la da
   a todas sus constancias emitidas. Devuelve cuántas cambiaron de diseño. */
export async function reemplazarPlantilla(marca: string, g: GrupoConstancias, ref: string, clave: string): Promise<number> {
  const [r] = await withDb(async (db) =>
    filas<{ n: number }>(await db.execute(sql`select public.admin_reemplazar_plantilla_constancia(${marca}::text, ${g}::text, ${ref}::text, ${clave}::text) as n`)),
  );
  return Number(r?.n ?? 0);
}

/* ---------- Versión vertical de cada curso o webinar (20261226000000_constancia_vertical.sql) ---------- */
const tablaDe = (g: GrupoConstancias) =>
  g === "webinars"
    ? sql`select w.slug as ref, w.plantilla_constancia_vertical as clave from public.webinars w`
    : sql`select ac.slug as ref, ac.plantilla_constancia_vertical as clave from public.academia_cursos ac`;

/* Plantillas verticales asignadas en la marca: ref -> clave. */
export async function verticales(marca: string, g: GrupoConstancias): Promise<Map<string, string>> {
  const marcaCol = g === "webinars" ? sql`w.marca` : sql`ac.marca`;
  const col = g === "webinars" ? sql`w.plantilla_constancia_vertical` : sql`ac.plantilla_constancia_vertical`;
  const r = await withDb(async (db) => filas<{ ref: string; clave: string }>(await db.execute(sql`${tablaDe(g)} where ${marcaCol} = ${marca} and ${col} is not null`)));
  return new Map(r.map((x) => [x.ref, x.clave]));
}

/* Pone (clave) o quita (null) la plantilla vertical. false si el curso o webinar no existe en la marca. */
export async function asignarVertical(marca: string, g: GrupoConstancias, ref: string, clave: string | null): Promise<boolean> {
  const [r] = await withDb(async (db) =>
    filas<{ ok: boolean }>(await db.execute(sql`select public.admin_diseno_vertical(${marca}::text, ${g}::text, ${ref}::text, ${clave}::text) as ok`)),
  );
  return r?.ok === true;
}

/* Borra un diseño sin constancias emitidas (20261227000000_borrar_diseno_constancia.sql). Devuelve la ruta de su imagen;
   null si no existe. Lanza si ya tiene constancias emitidas. */
export async function borrarDiseno(marca: string, clave: string): Promise<string | null> {
  const [r] = await withDb(async (db) =>
    filas<{ ruta: string | null }>(await db.execute(sql`select public.admin_borrar_diseno_constancia(${marca}::text, ${clave}::text) as ruta`)),
  );
  return r?.ruta ?? null;
}
