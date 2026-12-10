/* Diseños originales de constancias (scripts/migracion/subir-plantillas.mjs): manifiesto revisado y carga en PGlite. */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { colorHex, MANIFIESTO, revisarManifiesto, subirPlantillas } from "../../../scripts/migracion/subir-plantillas.mjs";
import { MAPA_CURSOS } from "../../../scripts/migracion/subir-progreso.mjs";
import { createTestDb, type TestDb } from "./db/pglite";

const manifiesto = JSON.parse(readFileSync(MANIFIESTO, "utf8")) as Array<Record<string, unknown>>;

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(async () => t?.close());

describe("manifiesto de diseños de Kirón", () => {
  it("es válido: 13 de cursos y 93 de webinars, sin claves repetidas", () => {
    const { filas, errores } = revisarManifiesto(manifiesto);
    expect(errores).toEqual([]);
    expect(filas.filter((f) => f.tipo === "curso")).toHaveLength(13);
    expect(filas.filter((f) => f.tipo === "webinar")).toHaveLength(93);
    expect(filas.every((f) => /^#[0-9a-f]{6}$/.test(f.nombre_color))).toBe(true);
  });

  it("trae el diseño de cada curso con constancias emitidas con el builder de Tutor", () => {
    const claves = new Set(manifiesto.map((m) => m.clave));
    for (const c of ["tutor_cb_24770", "tutor_cb_25814", "tutor_cb_29165", "tutor_cb_31633", "tutor_cb_32769", "tutor_cb_33397", "tutor_cb_34102", "tutor_cb_34125", "tutor_cb_36528"])
      expect(claves.has(c), c).toBe(true);
    expect(MAPA_CURSOS.kiron!.length).toBeGreaterThan(0);
  });

  it("el nombre cae dentro de la hoja y su caja no se sale por los lados", () => {
    for (const m of manifiesto as Array<{ clave: string; x: number; y: number; w: number }>) {
      expect(m.x - m.w / 2, m.clave).toBeGreaterThanOrEqual(-0.5);
      expect(m.x + m.w / 2, m.clave).toBeLessThanOrEqual(100.5);
      expect(m.y, m.clave).toBeGreaterThan(10);
      expect(m.y, m.clave).toBeLessThan(80);
    }
  });

  it("rechaza claves repetidas, rutas fuera de la marca y posiciones fuera de rango", () => {
    const malo = [
      { clave: "webinar_1", tipo: "webinar", ruta: "kiron/webinar_1.jpg", ancho: 1275, alto: 1650, x: 50, y: 30, w: 60, tam: 24 },
      { clave: "webinar_1", tipo: "webinar", ruta: "otra/webinar_1.jpg", ancho: 1275, alto: 1650, x: 150, y: 30, w: 60, tam: 2 },
    ];
    expect(revisarManifiesto(malo).errores).toEqual([
      "plantilla 2 (webinar_1): clave repetida",
      "plantilla 2 (webinar_1): ruta inválida",
      "plantilla 2 (webinar_1): x fuera de rango",
      "plantilla 2 (webinar_1): tam fuera de rango",
    ]);
    expect(colorHex("#0AF")).toBe("#00aaff");
    expect(colorHex("rojo")).toBe("#1d1d1b");
  });
});

describe("subir-plantillas.mjs", () => {
  it("sube cada imagen y da de alta o actualiza su fila; es idempotente", async () => {
    const { filas } = revisarManifiesto(manifiesto.slice(0, 3));
    const subidas: string[] = [];
    const ejecutar = async (texto: string, params: unknown[]) => (await t.pg.query(texto, params)).rows;
    const r = await subirPlantillas({ filas, ejecutar, leer: () => Buffer.from("jpg"), subir: async (ruta: string) => void subidas.push(ruta), log: () => undefined });
    expect(r).toEqual({ ok: 3, errores: 0 });
    expect(subidas).toEqual(filas.map((f) => f.imagen_ruta));
    await subirPlantillas({ filas: [{ ...filas[0]!, nombre_y: 42 }], ejecutar, leer: () => Buffer.from(""), subir: null, log: () => undefined });
    expect((await t.pg.query<{ n: number; y: string }>("select count(*)::int n, max(nombre_y)::text y from public.plantillas_constancia")).rows[0]).toEqual({ n: 3, y: "42.00" });
  });

  it("una imagen que no sube cuenta como error y no da de alta su fila", async () => {
    const { filas } = revisarManifiesto(manifiesto.slice(5, 6));
    const errores: string[] = [];
    const r = await subirPlantillas({
      filas,
      ejecutar: async (texto: string, params: unknown[]) => (await t.pg.query(texto, params)).rows,
      leer: () => Buffer.from(""),
      subir: async () => {
        throw Object.assign(new Error("x"), { statusCode: "413" });
      },
      log: () => undefined,
      logError: (...m: unknown[]) => void errores.push(m.map(String).join(" ")),
    });
    expect(r).toEqual({ ok: 0, errores: 1 });
    expect(errores).toEqual([`${filas[0]!.clave}: 413`]);
  });
});
