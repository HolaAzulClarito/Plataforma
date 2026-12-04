/* Conexión a Postgres (Supabase) con Drizzle. ADR-007.
   - Sin DATABASE_URL, hasDatabase() es false y los servicios usan el store en memoria (ADR-003).
   - Con DATABASE_URL, la base de datos manda: si falla, el servicio responde 503 y NO cae a los JSON.
   - El cliente se crea la primera vez que se usa (no al importar), así los tests y el arranque sin BD no abren conexiones.
   - Solo servidor: ESLint impide importarlo desde apps/web y packages/shared. */
import postgres, { type Options } from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "../db/schema";
import { env } from "../env";
import { HttpError } from "./http";

/* Cualquier base de Drizzle con este esquema: postgres-js en producción, PGlite en los tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/* Opciones del driver. prepare: false es obligatorio con el pooler de Supabase en modo transacción (puerto 6543).
   max bajo: el pooler de Supabase reparte pocas conexiones entre todos los clientes. Pruebas en Render; producción en el servidor de Grupo Garvo. */
export const connectionOptions = (): Options<Record<string, never>> => ({
  prepare: false,
  max: 5,
  idle_timeout: 20,
  connect_timeout: 10,
  /* Supabase exige TLS; en local (localhost) no hace falta. */
  ssl: env.DATABASE_URL && /@(localhost|127\.0\.0\.1)[:/]/.test(env.DATABASE_URL) ? false : "require",
  onnotice: () => {},
});

let client: ReturnType<typeof postgres> | null = null;
let instance: Db | null = null;
/* Base inyectada por los tests (PGlite). undefined = sin inyección; null = forzar "sin base de datos". */
let override: Db | null | undefined;

export const hasDatabase = (): boolean => (override === undefined ? !!env.DATABASE_URL : override !== null);

export const getDb = (): Db => {
  if (override !== undefined) {
    if (override === null) throw new Error("Sin base de datos configurada");
    return override;
  }
  if (!env.DATABASE_URL) throw new Error("Sin base de datos configurada");
  if (!instance) {
    client = postgres(env.DATABASE_URL, connectionOptions());
    instance = drizzle(client, { schema }) as unknown as Db;
  }
  return instance;
};

/* Cierra el pool (apagado ordenado del servidor). */
export const closeDb = async (): Promise<void> => {
  const c = client;
  client = null;
  instance = null;
  if (c) await c.end({ timeout: 5 });
};

/* Solo para tests. */
export const setDbForTests = (db: Db | null | undefined): void => {
  override = db;
};

/* Ejecuta una consulta y convierte cualquier falla de la base en 503 genérico.
   No se registra ni se devuelve el mensaje del driver (puede traer host, usuario o datos de la consulta): solo su código. */
export const withDb = async <T>(fn: (db: Db) => Promise<T>): Promise<T> => {
  try {
    return await fn(getDb());
  } catch (err) {
    if (err instanceof HttpError) throw err;
    const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "desconocido";
    console.error(`[db] consulta fallida (código ${code})`);
    throw new HttpError(503, "Servicio no disponible. Intenta de nuevo en unos minutos.");
  }
};
