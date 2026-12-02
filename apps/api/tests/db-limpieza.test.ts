/* supabase/pruebas/limpiar-datos-ficticios.sql: vacía los datos ficticios, conserva marcas y catálogo, y no borra nada
   si encuentra una cuenta que no termine en .test. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestDb, fakeAccount, ROOT, type TestDb } from "./db/pglite";

const LIMPIEZA = readFileSync(join(ROOT, "supabase", "pruebas", "limpiar-datos-ficticios.sql"), "utf8");

let t: TestDb | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

const count = async (sql: string) => Number((await t!.pg.query<{ n: number }>(`select count(*)::int as n from ${sql}`)).rows[0]!.n);

const sembrar = async () => {
  t = await createTestDb({ seed: true });
  const id = await fakeAccount(t.pg, 1);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca) values ($1, 'kiron')", [id]);
  /* Mismo dominio que generar-muestra-ficticia.mjs del paquete de migración. */
  await t.pg.query("insert into auth.users (email) values ('muestra1@ejemplo.test')");
  await t.pg.query("insert into public.intentos_login (marca, correo_hash, exitoso) values ('kiron', $1, true)", ["b".repeat(64)]);
  await t.pg.query("insert into legado.usuarios (marca, wp_id, email) values ('kiron', 1, 'persona1@ficticio.test')");
  await t.pg.query("insert into legado.mapa_cursos (marca, curso_wp_id, slug) values ('kiron', 1, 'curso-ficticio')");
};

describe("Limpieza de datos ficticios", () => {
  it("vacía legado, perfiles, intentos y cuentas ficticias; conserva marcas y catálogo", async () => {
    await sembrar();
    const productos = await count("public.productos");
    await t!.pg.exec(LIMPIEZA);
    expect(await count("auth.users")).toBe(0);
    expect(await count("public.perfiles")).toBe(0);
    expect(await count("public.intentos_login")).toBe(0);
    expect(await count("legado.usuarios")).toBe(0);
    expect(await count("legado.mapa_cursos")).toBe(0);
    expect(await count("public.marcas")).toBe(3);
    expect(await count("public.productos")).toBe(productos);
  }, 60_000);

  it("si hay una cuenta que no es ficticia, falla y no borra nada", async () => {
    await sembrar();
    await t!.pg.query("insert into auth.users (email) values ('alguien@ejemplo.com')");
    await expect(t!.pg.exec(LIMPIEZA)).rejects.toThrow(/no son ficticias/);
    await t!.pg.exec("rollback");
    expect(await count("auth.users")).toBe(3);
    expect(await count("public.perfiles")).toBe(1);
    expect(await count("legado.usuarios")).toBe(1);
  }, 60_000);
});
