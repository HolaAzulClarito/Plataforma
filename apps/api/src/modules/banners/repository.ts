/* Banners y su biblioteca en Postgres (20261230000000_banners.sql). Solo con sesión real y base de datos; el demo usa el
   store en memoria (service.ts). SQL directo como kiron_api: todo filtra por marca. */
import { sql } from "drizzle-orm";
import { withDb } from "../../lib/db";

const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

export interface FilaBanner {
  id: string;
  titulo: string;
  enlace: string | null;
  imagen: string;
  imagen_movil: string | null;
  ajuste: "completa" | "rellenar";
  pos_x: number;
  pos_y: number;
  zoom: number;
  fondo: string;
  movil_ajuste: "completa" | "rellenar";
  movil_pos_x: number;
  movil_pos_y: number;
  movil_zoom: number;
  movil_fondo: string;
  orden: number;
  publicado: boolean;
  /* AAAA-MM-DD o null (K-25). */
  vence: string | null;
}
export type DatosBanner = Omit<FilaBanner, "id" | "orden">;

export interface FilaImagen {
  id: string;
  nombre: string;
  ruta: string;
  ancho: number;
  alto: number;
}

const COLUMNAS = sql`b.id::text as id, b.titulo, b.enlace, b.imagen, b.imagen_movil, b.ajuste, b.pos_x, b.pos_y, b.zoom, b.fondo,
  b.movil_ajuste, b.movil_pos_x, b.movil_pos_y, b.movil_zoom, b.movil_fondo, b.orden, b.publicado,
  to_char(b.vence, 'YYYY-MM-DD') as vence`;

export async function listar(marca: string, soloPublicados: boolean): Promise<FilaBanner[]> {
  return withDb(async (db) =>
    filas<FilaBanner>(
      await db.execute(
        sql`select ${COLUMNAS} from public.banners b where b.marca = ${marca} ${soloPublicados ? sql`and b.publicado` : sql``} order by b.orden, b.creado_en`,
      ),
    ),
  );
}

export async function porId(marca: string, id: string): Promise<FilaBanner | null> {
  const [b] = await withDb(async (db) => filas<FilaBanner>(await db.execute(sql`select ${COLUMNAS} from public.banners b where b.marca = ${marca} and b.id = ${id}::uuid`)));
  return b ?? null;
}

export async function crear(marca: string, b: DatosBanner): Promise<string> {
  const [r] = await withDb(async (db) =>
    filas<{ id: string }>(
      await db.execute(sql`insert into public.banners (marca, titulo, enlace, imagen, imagen_movil, ajuste, pos_x, pos_y, zoom, fondo,
          movil_ajuste, movil_pos_x, movil_pos_y, movil_zoom, movil_fondo, publicado, vence, orden)
        values (${marca}, ${b.titulo}, ${b.enlace}, ${b.imagen}, ${b.imagen_movil}, ${b.ajuste}, ${b.pos_x}, ${b.pos_y}, ${b.zoom}, ${b.fondo},
          ${b.movil_ajuste}, ${b.movil_pos_x}, ${b.movil_pos_y}, ${b.movil_zoom}, ${b.movil_fondo}, ${b.publicado}, ${b.vence}::date,
          (select coalesce(max(x.orden), -1) + 1 from public.banners x where x.marca = ${marca}))
        returning id::text as id`),
    ),
  );
  return r!.id;
}

export async function actualizar(marca: string, id: string, b: DatosBanner): Promise<void> {
  await withDb(async (db) =>
    db.execute(sql`update public.banners set titulo = ${b.titulo}, enlace = ${b.enlace}, imagen = ${b.imagen}, imagen_movil = ${b.imagen_movil},
      ajuste = ${b.ajuste}, pos_x = ${b.pos_x}, pos_y = ${b.pos_y}, zoom = ${b.zoom}, fondo = ${b.fondo},
      movil_ajuste = ${b.movil_ajuste}, movil_pos_x = ${b.movil_pos_x}, movil_pos_y = ${b.movil_pos_y}, movil_zoom = ${b.movil_zoom}, movil_fondo = ${b.movil_fondo}, publicado = ${b.publicado},
      vence = ${b.vence}::date
      where marca = ${marca} and id = ${id}::uuid`),
  );
}

export async function borrar(marca: string, id: string): Promise<void> {
  await withDb(async (db) => db.execute(sql`delete from public.banners where marca = ${marca} and id = ${id}::uuid`));
}

/* ids en el orden nuevo: orden = posición. */
export async function ordenar(marca: string, ids: string[]): Promise<void> {
  await withDb(async (db) => {
    for (const [i, id] of ids.entries()) await db.execute(sql`update public.banners set orden = ${i} where marca = ${marca} and id = ${id}::uuid`);
  });
}

/* ---------- Biblioteca ---------- */

export async function imagenes(marca: string): Promise<FilaImagen[]> {
  return withDb(async (db) =>
    filas<FilaImagen>(await db.execute(sql`select id::text as id, nombre, ruta, ancho, alto from public.banner_imagenes where marca = ${marca} order by creado_en desc`)),
  );
}

export async function imagenPorId(marca: string, id: string): Promise<FilaImagen | null> {
  const [r] = await withDb(async (db) =>
    filas<FilaImagen>(await db.execute(sql`select id::text as id, nombre, ruta, ancho, alto from public.banner_imagenes where marca = ${marca} and id = ${id}::uuid`)),
  );
  return r ?? null;
}

export async function crearImagen(marca: string, i: Omit<FilaImagen, "id">): Promise<string> {
  const [r] = await withDb(async (db) =>
    filas<{ id: string }>(
      await db.execute(sql`insert into public.banner_imagenes (marca, nombre, ruta, ancho, alto) values (${marca}, ${i.nombre}, ${i.ruta}, ${i.ancho}, ${i.alto}) returning id::text as id`),
    ),
  );
  return r!.id;
}

export async function borrarImagen(marca: string, id: string): Promise<void> {
  await withDb(async (db) => db.execute(sql`delete from public.banner_imagenes where marca = ${marca} and id = ${id}::uuid`));
}
