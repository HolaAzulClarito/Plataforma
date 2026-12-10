/* Historial de WordPress a la plataforma (scripts/migracion/subir-progreso.mjs) contra las migraciones reales en PGlite:
   cruce de webinars, registros, constancias de webinar (emitidas por la plataforma o migradas) y de cursos. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cruzarWebinars, MAPA_CURSOS, recortarSlug, subirProgreso } from "../../../scripts/migracion/subir-progreso.mjs";
import { createTestDb, type TestDb } from "./db/pglite";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(async () => t?.close());

const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await t.pg.query<T>(sql, params)).rows;
const ejecutar = (texto: string, params: unknown[]) => t.pg.query(texto, params);

const AHORA = new Date("2026-12-10T18:00:00Z");
const TITULOS = new Map([["oftalmologia", "Bloque 1 · Oftalmología y otitis"], ["diplomado-inmunologia", "Examen final · Diplomado de Inmunología"]]);

let logs: string[];
const correr = () => subirProgreso({ ejecutar, ahora: AHORA, titulos: TITULOS, log: (...a: unknown[]) => logs.push(a.map(String).join(" ")) });

async function cuenta(wpId: number, email: string, conCuenta = true) {
  let id: string | null = null;
  if (conCuenta) [{ id } = { id: null }] = await q<{ id: string }>("insert into auth.users (email) values ($1) returning id", [email]);
  await q("insert into legado.usuarios (marca, wp_id, email, cuenta_id) values ('kiron', $1, $2, $3)", [wpId, email, id]);
  return id;
}

const webinarPlataforma = async (slug: string, inicio: string) =>
  (
    await q<{ id: string }>(
      `insert into public.webinars (marca, slug, titulo, titulo_en, grado, ponente, inicio, duracion, umbral, modo, publicado)
       values ('kiron', $1, 'Webinar de prueba', 'Test webinar', 'MVZ', 'Ponente Ficticio', $2, 90, 45, 'cloudflare', true) returning id`,
      [slug, inicio],
    )
  )[0]!.id;

const webinarLegado = (wpId: number, slug: string, titulo: string, inicio: string, fondo: string | null = `${wpId}.png`) =>
  q("insert into legado.webinars (marca, wp_id, slug, titulo, inicio, plantilla_constancia) values ('kiron', $1, $2, $3, $4, $5)", [wpId, slug, titulo, inicio, fondo]);

const registro = (wpId: number, webinar: number, usuario: number | null, constancia = true, email: string | null = null) =>
  q(
    "insert into legado.registros_webinar (marca, wp_id, webinar_wp_id, usuario_wp_id, email, estado, registrado_en, tiene_constancia_hoy) values ('kiron', $1, $2, $3, $4, 'c', '2021-01-01', $5)",
    [wpId, webinar, usuario, email, constancia],
  );

beforeEach(async () => {
  logs = [];
  await t.pg.exec(`
    delete from public.constancias; delete from public.webinar_registros; delete from public.webinars where marca = 'kiron';
    delete from legado.registros_webinar; delete from legado.webinars; delete from legado.constancias_cursos;
    delete from legado.cursos; delete from legado.mapa_cursos; delete from legado.usuarios; delete from auth.users;`);
});
afterEach(() => {
  /* Ningún mensaje del script incluye correos. */
  for (const l of logs) expect(l).not.toMatch(/@/);
});

describe("subir-progreso.mjs: cruce de webinars", () => {
  it("cruza por el slug recortado a 60 caracteres y desempata un webinar repetido por el día", () => {
    const largo = "estreno-parasitos-en-cachorros-vs-los-4-fantasticos-como-los-resuelvo";
    expect(recortarSlug(largo)).toBe("estreno-parasitos-en-cachorros-vs-los-4-fantasticos-como-los");
    expect(recortarSlug("abc-")).toBe("abc");
    const cruce = cruzarWebinars(
      [
        { wp_id: 1, slug: largo, inicio: "2021-11-10T19:00:00Z" },
        { wp_id: 2, slug: `${largo}-2`, inicio: "2022-02-09T19:00:00Z" },
        { wp_id: 3, slug: "urgencias-oftalmicas", inicio: "2020-05-20T19:00:00Z" },
        { wp_id: 4, slug: "fuera-de-la-plataforma", inicio: "2020-05-20T19:00:00Z" },
        { wp_id: 5, slug: "prueba-de-evento", inicio: null },
      ],
      [
        { id: "a", slug: recortarSlug(largo), inicio: "2022-02-09T19:00:00Z" },
        { id: "b", slug: "urgencias-oftalmicas", inicio: "2020-05-20T19:00:00Z" },
        { id: "c", slug: "prueba-de-evento", inicio: null },
      ],
      [5],
    );
    expect(cruce).toEqual([
      { wp_id: 2, webinar_id: "a" },
      { wp_id: 3, webinar_id: "b" },
    ]);
  });

  it("el mapa de cursos apunta solo a cursos de la plataforma", async () => {
    const { cursosDeLaPlataforma } = await import("../../../scripts/migracion/subir-progreso.mjs");
    const titulos = cursosDeLaPlataforma();
    for (const m of MAPA_CURSOS.kiron!) expect(titulos.has(m.slug), m.slug).toBe(true);
  });
});

describe("subir-progreso.mjs: historial a la plataforma", () => {
  it("sube registros de webinars cruzados, emite sus constancias, migra las de webinars fuera y las de cursos; es idempotente", async () => {
    const ana = await cuenta(1, "ana@ejemplo.test");
    const beto = await cuenta(2, "beto@ejemplo.test");
    await cuenta(3, "sin-cuenta@ejemplo.test", false);

    const id = await webinarPlataforma("urgencias-oftalmicas", "2020-05-20T19:00:00Z");
    await webinarPlataforma("proximo-webinar", "2027-01-20T19:00:00Z");
    await webinarLegado(10, "urgencias-oftalmicas", "Urgencias Oftálmicas", "2020-05-20T19:00:00Z");
    await webinarLegado(11, "congreso-fuera", '"Congreso &amp; Taller"', "2021-08-18T19:00:00Z");
    await webinarLegado(24911, "prueba-28-mayo", "Prueba 28 mayo", "2024-02-28T19:00:00Z");

    await registro(100, 10, 1);
    await registro(101, 10, 1); // doble en WordPress: un solo registro
    await registro(102, 10, 2, false); // sin constancia en WordPress: la plataforma igual la emite (regla del 08/12/2026)
    await registro(103, 10, 3); // sin cuenta: se queda en legado
    await registro(104, 10, null, true, "suelto@ejemplo.test");
    await registro(105, 11, 1);
    await registro(106, 11, 2, false); // sin constancia en WordPress: no se migra
    await registro(107, 24911, 1); // evento de prueba: nada

    await q("insert into legado.cursos (marca, wp_id, slug, titulo, estado, contenido) values ('kiron', 34748, 'bloque-1', 'BLOQUE 1', 'publish', '{}'), ('kiron', 17991, 'oftalmologia-veterinaria', 'Oftalmología veterinaria. ', 'publish', '{}'), ('kiron', 34105, 'examen-final', 'Examen', 'publish', '{}')");
    await q(
      `insert into legado.constancias_cursos (marca, folio, usuario_wp_id, curso_wp_id, emitida_en, plantilla_wp) values
        ('kiron', 'AB12CD34EF', 1, 34748, '2025-03-01T03:00:00Z', 'clasica'),
        ('kiron', 'ab12cd34f0', 1, 34748, '2025-03-02T18:00:00Z', null),
        ('kiron', 'cd34ef56ab', 2, 17991, '2023-01-10T18:00:00Z', null),
        ('kiron', 'ef56ab78cd', 2, 34105, '2026-06-10T18:00:00Z', null),
        ('kiron', 'aa11bb22cc', 3, 34748, '2025-01-01T18:00:00Z', null)`,
    );

    const r = await correr();
    expect(r).toMatchObject({ conDiseno: 1, webinarsCruzados: 1, registros: 2, emitidas: 2, migradasWebinar: 1, migradasCursos: 4, cursosSinCuenta: 1 });
    expect(await q("select plantilla_constancia from public.webinars where id = $1", [id])).toEqual([{ plantilla_constancia: "webinar_10" }]);
    expect(r.registrosFuera).toEqual({ sin_webinar: 3, sin_cuenta: 2 });

    expect(await q("select cuenta_id from public.webinar_registros where webinar_id = $1 order by cuenta_id", [id])).toHaveLength(2);
    expect(await q("select curso_wp_id, slug from legado.mapa_cursos order by curso_wp_id")).toHaveLength(MAPA_CURSOS.kiron!.length);

    const deAna = await q<{ tipo: string; ref: string; titulo: string; fecha: string; origen: string; folio: string; plantilla: string | null }>(
      "select tipo, ref, titulo, to_char(fecha, 'DD/MM/YYYY') fecha, origen, folio, plantilla from public.constancias where cuenta_id = $1 order by tipo, folio",
      [ana],
    );
    expect(deAna).toEqual([
      /* Constancias dobles de WordPress: se conservan las dos, con su folio en minúsculas y la fecha del centro de México. */
      { tipo: "curso", ref: "oftalmologia", titulo: "Bloque 1 · Oftalmología y otitis", fecha: "28/02/2025", origen: "migrada", folio: "ab12cd34ef", plantilla: "clasica" },
      { tipo: "curso", ref: "oftalmologia", titulo: "Bloque 1 · Oftalmología y otitis", fecha: "02/03/2025", origen: "migrada", folio: "ab12cd34f0", plantilla: null },
      { tipo: "webinar", ref: "congreso-fuera", titulo: "Congreso & Taller", fecha: "18/08/2021", origen: "migrada", folio: expect.stringMatching(/^KI-2021-\d{6}$/), plantilla: "webinar_11" },
      { tipo: "webinar", ref: "urgencias-oftalmicas", titulo: "Webinar de prueba", fecha: "20/05/2020", origen: "webinar", folio: expect.stringMatching(/^KI-2026-\d{6}$/), plantilla: "webinar_10" },
    ]);
    const deBeto = await q<{ tipo: string; ref: string; titulo: string }>("select tipo, ref, titulo from public.constancias where cuenta_id = $1 order by tipo, ref", [beto]);
    expect(deBeto).toEqual([
      { tipo: "curso", ref: "oftalmologia-veterinaria", titulo: "Oftalmología veterinaria." },
      { tipo: "diplomado", ref: "diplomado-inmunologia", titulo: "Examen final · Diplomado de Inmunología" },
      { tipo: "webinar", ref: "urgencias-oftalmicas", titulo: "Webinar de prueba" },
    ]);

    /* Constancias de antes de cargar los diseños: la emitida sin diseño y la migrada con el nombre del archivo. */
    await q("update public.constancias set plantilla = null where cuenta_id = $1 and origen = 'webinar'", [beto]);
    await q("update public.constancias set plantilla = '11.png' where cuenta_id = $1 and origen = 'migrada' and tipo = 'webinar'", [ana]);
    logs = [];
    expect(await correr()).toMatchObject({ disenosAsignados: 2 });
    expect(await q("select plantilla from public.constancias where tipo = 'webinar' order by plantilla")).toEqual([
      { plantilla: "webinar_10" },
      { plantilla: "webinar_10" },
      { plantilla: "webinar_11" },
    ]);

    /* Segunda corrida: no agrega nada. */
    logs = [];
    expect(await correr()).toMatchObject({ conDiseno: 0, disenosAsignados: 0, registros: 0, emitidas: 0, migradasWebinar: 0, migradasCursos: 0 });
    expect(await q("select count(*)::int n from public.constancias")).toEqual([{ n: 7 }]);

    /* La persona que faltaba ya tiene cuenta: su constancia de curso y su registro llegan en la siguiente corrida. */
    const carla = (await q<{ id: string }>("insert into auth.users (email) values ('sin-cuenta@ejemplo.test') returning id"))[0]!.id;
    await q("update legado.usuarios set cuenta_id = $1 where wp_id = 3", [carla]);
    logs = [];
    expect(await correr()).toMatchObject({ registros: 1, emitidas: 1, migradasCursos: 1, cursosSinCuenta: 0 });
  });
});
