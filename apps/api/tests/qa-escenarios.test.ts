/* Script QA preparar-escenarios-curso.mjs (K-07 + K-28) contra migraciones reales en PGlite ejecutado como kiron_api
   (el mismo rol que usa apps/api/.env) con Auth simulado. Solo datos ficticios (.test). */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GuardaError } from "../../../scripts/migracion/guarda.mjs";
import { ESCENARIOS_QA, prepararEscenarios, repositorioQa, type AdminAuthQa } from "../../../scripts/qa/preparar-escenarios-curso.mjs";
import { createTestDb, type TestDb } from "./db/pglite";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(async () => t?.close());

const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await t.pg.query<T>(sql, params)).rows;
const comoSuper = async <T>(fn: () => Promise<T>): Promise<T> => {
  await t.pg.exec("reset role");
  try {
    return await fn();
  } finally {
    await t.pg.exec("set role kiron_api");
  }
};
const db = () => repositorioQa(async (texto, params = []) => (await t.pg.query<Record<string, unknown>>(texto, params)).rows);

const authFalso = (): { admin: AdminAuthQa; creados: string[]; actualizados: string[] } => {
  const creados: string[] = [];
  const actualizados: string[] = [];
  const admin: AdminAuthQa = {
    async createUser({ email }) {
      const existe = await comoSuper(() => q<{ id: string }>("select id::text as id from auth.users where lower(email) = lower($1)", [email]));
      if (existe.length) return { data: null, error: { code: "email_exists", status: 422, message: "already exists" } };
      const [row] = await comoSuper(() => q<{ id: string }>("insert into auth.users (email) values ($1) returning id::text as id", [email]));
      creados.push(email);
      return { data: { user: { id: row!.id } }, error: null };
    },
    async updateUserById(id) {
      actualizados.push(id);
      return { data: { user: { id } }, error: null };
    },
    async listUsers() {
      const users = await comoSuper(() => q<{ id: string; email: string }>("select id::text as id, email from auth.users"));
      return { data: { users }, error: null };
    },
  };
  return { admin, creados, actualizados };
};

beforeEach(async () => {
  await t.pg.exec("reset role");
  await t.pg.exec("delete from public.constancias; delete from public.webinar_registros; delete from public.webinars; delete from public.academia_registros; delete from public.academia_cursos; delete from public.perfiles; delete from auth.users;");
  await t.pg.exec(`
    insert into public.academia_cursos (id, marca, slug, titulo, tipo, categoria, estado, fecha, modulos, examen) values
      ('c-qa-1', 'kiron', 'curso-qa', 'Curso QA Principal', 'Curso', 'Clínica', 'publicado', '01/12/2026',
       '[{"nombre":"Módulo 1","lecciones":[{"titulo":"L1","dur":"05:00"},{"titulo":"L2","dur":"05:00"},{"titulo":"L3","dur":"05:00"},{"titulo":"L4","dur":"05:00"}]}]'::jsonb,
       '{"titulo":"Examen final","preguntas":[]}'::jsonb),
      ('c-qa-2', 'kiron', 'diplomado-qa', 'Diplomado QA', 'Diplomado', 'Clínica', 'publicado', '01/12/2026',
       '[{"nombre":"Módulo 1","lecciones":[{"titulo":"D1","dur":"10:00"}]}]'::jsonb,
       '{"titulo":"Examen final","preguntas":[]}'::jsonb);
    insert into public.webinars (marca, slug, titulo, titulo_en, grado, ponente, inicio, duracion, umbral, modo, youtube_id, publicado)
    values ('kiron', 'webinar-qa', 'Webinar QA Concluido', 'QA Webinar', 'MVZ', 'Ponente QA', '2026-12-01T20:00:00Z', 90, 45, 'youtube', 'abcdefghijk', true);
  `);
  await t.pg.exec("set role kiron_api");
});

describe("preparar-escenarios-curso.mjs como kiron_api (K-07 y K-28)", () => {
  it("crea los 4 escenarios QA (A, B, C, D) y el usuario de tutoriales (K-28) como kiron_api y es idempotente", async () => {
    const auth = authFalso();
    const ahora = new Date("2026-12-21T18:00:00Z");

    const r1 = await prepararEscenarios({
      db: db(),
      admin: auth.admin,
      marca: "kiron",
      cursoSlug: "curso-qa",
      password: "Clave-QA-Ficticia-123",
      modo: "pruebas",
      ahora,
    });
    expect(r1.simular).toBe(false);
    expect(r1.curso).toBe("curso-qa");
    expect(r1.totalLecciones).toBe(4);
    expect(r1.leccionesParciales).toBe(2);
    expect(r1.webinar).toBe("webinar-qa");
    expect(r1.diplomado).toBe("diplomado-qa");
    expect(auth.creados).toHaveLength(5);

    const idDe = async (correo: string) => (await comoSuper(() => q<{ id: string }>("select id::text as id from auth.users where email = $1", [correo])))[0]!.id;
    const avanceDe = async (id: string) =>
      (await q<{ datos: { done: number[] } }>("select datos from public.academia_registros where cuenta_id = $1::uuid and coleccion = 'avance' and clave = $2", [id, `${id}|curso-qa`]))[0]?.datos;
    const intentosDe = async (id: string) =>
      (await q<{ datos: { nota: number; ok: boolean } }>("select datos from public.academia_registros where cuenta_id = $1::uuid and coleccion = 'intentos'", [id])).map((x) => x.datos);
    const certsDe = async (id: string) =>
      (await q<{ tipo: string; ref: string }>("select tipo, ref from public.constancias where cuenta_id = $1::uuid order by tipo", [id]));

    const idA = await idDe("escenario.a@kiron.test");
    expect((await avanceDe(idA))?.done).toEqual([0, 1]);
    expect(await intentosDe(idA)).toEqual([]);
    expect(await certsDe(idA)).toEqual([]);

    const idB = await idDe("escenario.b@kiron.test");
    expect((await avanceDe(idB))?.done).toEqual([0, 1, 2, 3]);
    expect(await intentosDe(idB)).toMatchObject([{ nota: 50, ok: false }]);
    expect(await certsDe(idB)).toEqual([]);

    const idC = await idDe("escenario.c@kiron.test");
    expect((await avanceDe(idC))?.done).toEqual([0, 1, 2, 3]);
    expect(await intentosDe(idC)).toMatchObject([{ nota: 95, ok: true }]);
    expect(await certsDe(idC)).toEqual([{ tipo: "curso", ref: "curso-qa" }]);

    const idD = await idDe("escenario.d@kiron.test");
    expect(await certsDe(idD)).toEqual([
      { tipo: "curso", ref: "curso-qa" },
      { tipo: "diplomado", ref: "diplomado-qa" },
      { tipo: "webinar", ref: "webinar-qa" },
    ]);

    const idT = await idDe("tutoriales.video@kiron.test");
    expect(await avanceDe(idT)).toBeUndefined();
    expect(await intentosDe(idT)).toEqual([]);
    expect(await certsDe(idT)).toEqual([]);

    /* Idempotencia: volver a correr actualiza contraseñas y no duplica constancias */
    const r2 = await prepararEscenarios({
      db: db(),
      admin: auth.admin,
      marca: "kiron",
      cursoSlug: "curso-qa",
      password: "Clave-QA-Ficticia-123",
      modo: "pruebas",
      ahora,
    });
    expect(r2.usuarios.every((u) => u.cuentaEstado === "existente")).toBe(true);
    expect(auth.actualizados).toHaveLength(5);
    expect(await certsDe(idD)).toHaveLength(3);
  });

  it("en modo --simular no crea cuentas ni escribe registros; rechaza contraseñas cortas y correos no .test en pruebas", async () => {
    const r = await prepararEscenarios({ db: db(), admin: null, marca: "kiron", simular: true, modo: "pruebas" });
    expect(r.simular).toBe(true);
    expect(await comoSuper(() => q("select 1 from auth.users"))).toEqual([]);
    await expect(
      prepararEscenarios({ db: db(), admin: authFalso().admin, marca: "kiron", password: "corta", modo: "pruebas" }),
    ).rejects.toThrow(GuardaError);
    await expect(
      prepararEscenarios({
        db: db(),
        admin: authFalso().admin,
        marca: "kiron",
        password: "Clave-QA-Ficticia-123",
        modo: "pruebas",
        escenarios: [{ ...ESCENARIOS_QA[0]!, correo: "real@dominio.mx" }],
      }),
    ).rejects.toThrow(GuardaError);
  });
});
