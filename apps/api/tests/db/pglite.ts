/* Postgres en memoria (PGlite, WASM) para probar las migraciones reales de supabase/migrations y los repositorios,
   sin Docker ni conexión a Supabase. Solo datos ficticios.
   Simula lo mínimo de un proyecto Supabase: los roles anon, authenticated y service_role, sus permisos por defecto
   en public y la tabla auth.users. */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "../../src/db/schema";
import type { Db } from "../../src/lib/db";

export const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
export const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");

export const migrationFiles = (): string[] =>
  readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{14}_.+\.sql$/.test(f))
    .sort();

const SUPABASE_STUB = `
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  end $$;
  -- Permisos por defecto de un proyecto Supabase: todo lo que se crea en public nace abierto para estos roles.
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create schema if not exists auth;
  create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text);
`;

export interface TestDb {
  pg: PGlite;
  db: Db;
  close: () => Promise<void>;
}

/* Base nueva con todas las migraciones aplicadas en orden y, si se pide, el seed del catálogo. */
export const createTestDb = async ({ seed = false }: { seed?: boolean } = {}): Promise<TestDb> => {
  const pg = new PGlite();
  await pg.exec(SUPABASE_STUB);
  for (const f of migrationFiles()) {
    try {
      await pg.exec(readFileSync(join(MIGRATIONS_DIR, f), "utf8"));
    } catch (e) {
      throw new Error(`La migración ${f} falló: ${(e as Error).message}`, { cause: e });
    }
  }
  if (seed) await pg.exec(readFileSync(join(ROOT, "supabase", "seed.sql"), "utf8"));
  const db = drizzle(pg, { schema }) as unknown as Db;
  return { pg, db, close: () => pg.close() };
};

/* Cuenta ficticia en auth.users. Los correos usan el dominio reservado .test (RFC 2606): nunca son reales. */
export const fakeAccount = async (pg: PGlite, n: number): Promise<string> => {
  const r = await pg.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [`persona${n}@ficticio.test`]);
  return r.rows[0]!.id;
};
