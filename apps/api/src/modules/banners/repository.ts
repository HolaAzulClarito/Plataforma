/* Banners en Postgres (20261230000000_banners.sql). Solo con sesión real y base de datos; el demo usa el store en
   memoria (service.ts). SQL directo como kiron_api: todo filtra por marca. */
import { sql } from "drizzle-orm";
import { withDb } from "../../lib/db";

const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

export interface FilaBanner {
  id: string;
  titulo: string;
  enlace: string | null;
  imagen_ruta: string;
  imagen_movil_ruta: string | null;
  ancho: number;
  alto: number;
  orden: number;
  publicado: boolean;
}

const COLUMNAS = sql`b.id::text as id, b.titulo, b.enlace, b.imagen_ruta, b.imagen_movil_ruta, b.ancho, b.alto, b.orden, b.publicado`;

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

export async function crear(marca: string, b: Omit<FilaBanner, "id" | "orden">): Promise<string> {
  const [r] = await withDb(async (db) =>
    filas<{ id: string }>(
      await db.execute(sql`insert into public.banners (marca, titulo, enlace, imagen_ruta, imagen_movil_ruta, ancho, alto, publicado, orden)
        values (${marca}, ${b.titulo}, ${b.enlace}, ${b.imagen_ruta}, ${b.imagen_movil_ruta}, ${b.ancho}, ${b.alto}, ${b.publicado},
          (select coalesce(max(x.orden), -1) + 1 from public.banners x where x.marca = ${marca}))
        returning id::text as id`),
    ),
  );
  return r!.id;
}

export async function actualizar(marca: string, id: string, b: Omit<FilaBanner, "id" | "orden">): Promise<void> {
  await withDb(async (db) =>
    db.execute(sql`update public.banners set titulo = ${b.titulo}, enlace = ${b.enlace}, imagen_ruta = ${b.imagen_ruta},
      imagen_movil_ruta = ${b.imagen_movil_ruta}, ancho = ${b.ancho}, alto = ${b.alto}, publicado = ${b.publicado}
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
