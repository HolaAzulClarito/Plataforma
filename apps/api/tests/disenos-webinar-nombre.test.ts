/* 20261229000000_disenos_webinar_nombre.sql (decisión del 15/12/2026): los diseños de webinar existentes toman el espacio
   del nombre elegido por el equipo; los de curso no cambian. PGlite, datos ficticios. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CAJA_NOMBRE_INICIAL } from "@kiron/shared";
import { createTestDb, MIGRATIONS_DIR, type TestDb } from "./db/pglite";

let t: TestDb;
const MIGRACION = readFileSync(join(MIGRATIONS_DIR, "20261229000000_disenos_webinar_nombre.sql"), "utf8");
const caja = async (clave: string) =>
  (
    await t.pg.query<{ x: number; y: number; w: number; tam: number; peso: number; color: string }>(
      "select nombre_x::float as x, nombre_y::float as y, nombre_ancho::float as w, nombre_tam::float as tam, nombre_peso as peso, nombre_color as color from public.plantillas_constancia where clave = $1",
      [clave],
    )
  ).rows[0];

describe("espacio del nombre de los diseños de webinar", () => {
  beforeAll(async () => {
    t = await createTestDb();
    await t.pg.query(
      `insert into public.plantillas_constancia (marca, clave, nombre, tipo, imagen_ruta, ancho, alto, nombre_x, nombre_y, nombre_ancho, nombre_tam, nombre_peso, nombre_color) values
        ('kiron', 'webinar_viejo', 'Webinar viejo', 'webinar', 'kiron/webinar_viejo.png', 1650, 1275, 41.5, 52, 60, 28, 600, '#1d1d1b'),
        ('kiron', 'curso_viejo', 'Curso viejo', 'curso', 'kiron/curso_viejo.png', 1650, 1275, 41.5, 52, 60, 28, 600, '#1d1d1b')`,
    );
  }, 60_000);
  afterAll(async () => {
    await t?.close();
  });

  it("los de webinar toman 50 %, 38 %, 70 %, 63, negrita y #8CC802 (igual que un diseño nuevo); los de curso no", async () => {
    await t.pg.exec(MIGRACION);
    expect(await caja("webinar_viejo")).toEqual({ x: 50, y: 38, w: 70, tam: 63, peso: 700, color: "#8cc802" });
    expect(await caja("webinar_viejo")).toEqual(CAJA_NOMBRE_INICIAL);
    expect(await caja("curso_viejo")).toEqual({ x: 41.5, y: 52, w: 60, tam: 28, peso: 600, color: "#1d1d1b" });
    /* Idempotente. */
    await t.pg.exec(MIGRACION);
    expect(await caja("webinar_viejo")).toEqual(CAJA_NOMBRE_INICIAL);
  });
});
