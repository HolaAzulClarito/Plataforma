/* Constancias en Postgres (20261207000000 y 20261211000000). Solo con sesión real y base de datos; el modo demo usa el
   store en memoria (service.ts). kiron_api solo lee; la emisión va por public.emitir_constancias_webinar. */
import { sql } from "drizzle-orm";
import type { CertificateKind, CertificateOrigin } from "@kiron/shared";
import { withDb } from "../../lib/db";

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

export interface FilaConstancia {
  folio: string;
  cuenta_id: string | null;
  marca: string | null;
  tipo: CertificateKind;
  ref: string;
  titulo: string;
  /* DD/MM/AAAA */
  fecha: string;
  origen: CertificateOrigin;
  plantilla: string | null;
}

const COLUMNAS = sql`folio, cuenta_id, marca, tipo, ref, titulo, to_char(fecha, 'DD/MM/YYYY') as fecha, origen, plantilla`;

/* Emite las constancias de webinar pendientes de la cuenta (webinars concluidos a los que se registró). Idempotente. */
export async function emitirWebinars(marca: string, cuentaId: string, ahora: Date): Promise<number> {
  const [r] = await withDb(async (db) =>
    filas<{ n: number }>(await db.execute(sql`select public.emitir_constancias_webinar(${marca}, ${cuentaId}::uuid, ${ahora.toISOString()}::timestamptz) as n`)),
  );
  return r?.n ?? 0;
}

/* Constancias de la cuenta en esta marca (y las migradas sin marca), de la más reciente a la más antigua. */
export async function deCuenta(marca: string, cuentaId: string): Promise<FilaConstancia[]> {
  return withDb(async (db) =>
    filas<FilaConstancia>(
      await db.execute(sql`select ${COLUMNAS} from public.constancias
        where cuenta_id = ${cuentaId}::uuid and (marca = ${marca} or marca is null)
        order by constancias.fecha desc, folio desc`),
    ),
  );
}

export async function porFolio(folio: string): Promise<FilaConstancia | null> {
  const [c] = await withDb(async (db) => filas<FilaConstancia>(await db.execute(sql`select ${COLUMNAS} from public.constancias where folio = ${folio}`)));
  return c ?? null;
}

/* Diseño original de una constancia (20261222000000_plantillas_constancia.sql). */
export interface FilaPlantilla {
  clave: string;
  nombre: string;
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

export async function plantilla(marca: string, clave: string): Promise<FilaPlantilla | null> {
  const [p] = await withDb(async (db) =>
    filas<FilaPlantilla>(
      await db.execute(sql`select clave, nombre, imagen_ruta, ancho, alto, nombre_x::float8 as nombre_x, nombre_y::float8 as nombre_y,
          nombre_ancho::float8 as nombre_ancho, nombre_tam::float8 as nombre_tam, nombre_peso, nombre_color
        from public.plantillas_constancia where marca = ${marca} and clave = ${clave}`),
    ),
  );
  return p ?? null;
}
