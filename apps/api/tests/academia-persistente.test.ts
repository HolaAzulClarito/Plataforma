/* Academia persistente (ADR-012, 20261225000000_academia_persistente.sql): inscripciones, avance, puntos y constancias
   de curso de cuentas reales sobreviven a un reinicio de la API. PGlite como kiron_api; solo datos ficticios. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setClock } from "../src/lib/clock";
import { setDbForTests } from "../src/lib/db";
import {
  borrarAcademiaDeCuenta,
  cargarAcademia,
  configurarPersistencia,
  guardarAcademia,
  reiniciarPersistencia,
} from "../src/modules/academia/persistencia";
import { emitirConstanciaCurso } from "../src/modules/constancias/service";
import { deleteAttempt, listAttempts, listRequests } from "../src/modules/examenes/service";
import { esCuentaId } from "../src/lib/usuario";
import { listGradebook, listStudents, reportCsv, studentDetail } from "../src/modules/academia/service";
import { adminEnroll, adminEnrollments, requestEnrollment, setEnrollmentState } from "../src/modules/inscripciones/service";
import { markLessonSeen, myCourses } from "../src/modules/progreso/service";
import { balanceOf } from "../src/modules/club/service";
import { db, resetStore } from "../src/store";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";

let t: TestDb;
let ana: string;
let beto: string;
const CURSO = "odontologia";

const registros = async () =>
  (await t.pg.query<{ coleccion: string; n: number }>("select coleccion, count(*)::int as n from public.academia_registros group by 1 order by 1")).rows;

/* Simula un reinicio del proceso: memoria nueva y carga desde la base. */
const reiniciar = async () => {
  resetStore();
  reiniciarPersistencia();
  await cargarAcademia();
};

beforeAll(async () => {
  t = await createTestDb();
  ana = await fakeAccount(t.pg, 1);
  beto = await fakeAccount(t.pg, 2);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Ana Ficticia'), ($2, 'kiron', 'Beto Ficticio')", [ana, beto]);
  await t.pg.exec("set role kiron_api");
  setDbForTests(t.db);
  setClock(() => new Date("2026-12-10T18:00:00Z"));
  configurarPersistencia({ persistente: () => true, marca: "kiron" });
}, 60_000);
afterAll(async () => {
  configurarPersistencia({ persistente: () => false });
  reiniciarPersistencia();
  resetStore();
  setDbForTests(null);
  setClock(null);
  await t?.close();
});
beforeEach(async () => {
  await reiniciar();
});

describe("academia persistente", () => {
  it("la inscripción, el avance y los puntos se guardan y vuelven después de un reinicio", async () => {
    const req = await requestEnrollment(ana, CURSO);
    expect(req.st).toBe("pending");
    const e = await setEnrollmentState(req.id, "approved");
    expect(e.st).toBe("approved");
    await markLessonSeen(ana, CURSO, 0);
    const puntos = balanceOf(ana);
    expect(await guardarAcademia()).toBeGreaterThan(0);
    expect((await registros()).map((r) => r.coleccion)).toEqual(expect.arrayContaining(["avance", "inscripciones", "movimientos", "puntos"]));
    /* Sin cambios no escribe nada. */
    expect(await guardarAcademia()).toBe(0);

    await reiniciar();
    const { cursos } = await myCourses(ana);
    expect(cursos.map((c) => [c.course.slug, c.hechas])).toEqual([[CURSO, 1]]);
    expect(balanceOf(ana)).toBe(puntos);
    /* Los datos de ejemplo (alumnos con nombre) nunca se guardan. */
    expect((await t.pg.query("select 1 from public.academia_registros where cuenta_id is null")).rows).toEqual([]);
  });

  it("la constancia de curso se emite en la base con folio de la secuencia y el diseño del curso, una sola vez", async () => {
    await t.pg.exec("reset role");
    await t.pg.query(
      `insert into public.academia_cursos (id, marca, slug, titulo, tipo, categoria, estado, fecha, examen, plantilla_constancia)
       values ('c-odonto', 'kiron', $1, 'Odontología', 'Curso', 'Odontología', 'publicado', '01/04/2026', '{}', 'tutor_cb_1')`,
      [CURSO],
    );
    await t.pg.exec("set role kiron_api");
    const c = await emitirConstanciaCurso(beto, "curso", CURSO, "Odontología");
    expect(c).toMatchObject({ folio: expect.stringMatching(/^KI-2026-\d{6}$/), origen: "academia", plantilla: "tutor_cb_1", fecha: "10/12/2026" });
    expect((await emitirConstanciaCurso(beto, "curso", CURSO, "Odontología")).folio).toBe(c.folio);
    await reiniciar();
    expect((await emitirConstanciaCurso(beto, "curso", CURSO, "Odontología")).folio).toBe(c.folio);
    expect(db().constancias.filter((x) => x.u === beto)).toHaveLength(1);
    const enBase = await t.pg.query("select folio, plantilla from public.constancias where cuenta_id = $1", [beto]);
    expect(enBase.rows).toEqual([{ folio: c.folio, plantilla: "tutor_cb_1" }]);
  });

  it("borrar un intento se guarda; con constancia en la base (también migrada) no se puede", async () => {
    const intento = (id: number, u: string) => ({ id, u, s: CURSO, n: 1, f: "10/12/2026", nota: 4, ok: false, t: 60, estado: "calificado" as const, ans: null, preguntas: [], sesion: null, iniciadaEn: null, venceEn: null });
    db().intentos.push(intento(9001, ana), intento(9002, beto));
    await guardarAcademia();
    /* La constancia de beto pasa a migrada: ya no se carga en memoria y la regla la busca en la base. */
    await t.pg.exec("reset role");
    await t.pg.query("update public.constancias set origen = 'migrada' where cuenta_id = $1", [beto]);
    await t.pg.exec("set role kiron_api");
    await reiniciar();
    expect(db().constancias.some((x) => x.u === beto)).toBe(false);
    await expect(deleteAttempt(9002)).rejects.toThrow(/certificado/);
    await deleteAttempt(9001);
    await guardarAcademia();
    await reiniciar();
    expect(db().intentos.filter((x) => x.u === ana || x.u === beto).map((x) => x.id)).toEqual([9002]);
  });

  it("al borrar el perfil de la marca se borra su academia", async () => {
    await requestEnrollment(beto, CURSO);
    await guardarAcademia();
    await borrarAcademiaDeCuenta(beto);
    expect(db().inscripciones.some((x) => x.u === beto)).toBe(false);
    expect((await t.pg.query("select 1 from public.academia_registros where cuenta_id = $1", [beto])).rows).toEqual([]);
    await guardarAcademia();
    await reiniciar();
    expect(db().inscripciones.some((x) => x.u === beto)).toBe(false);
    expect(db().inscripciones.some((x) => x.u === ana)).toBe(true);
  });

  it("la administración muestra nombre y correo de las cuentas reales, nunca el id, y sin alumnos de ejemplo", async () => {
    await t.pg.exec("reset role");
    const carla = await fakeAccount(t.pg, 3);
    const dora = await fakeAccount(t.pg, 4);
    await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Carla Ficticia'), ($2, 'kiron', null)", [carla, dora]);
    await t.pg.exec("set role kiron_api");
    expect(db().alumnos).toEqual([]);

    /* Inscripción manual por correo: también cuentas que todavía no tienen cursos. Sin nombre se muestra el correo. */
    await adminEnroll(CURSO, ["Persona3@ficticio.test", "persona4@ficticio.test"]);
    await expect(adminEnroll(CURSO, ["nadie@ficticio.test"])).rejects.toMatchObject({ status: 404 });
    db().intentos.push({ id: 9100, u: carla, s: CURSO, n: 1, f: "10/12/2026", nota: 9, ok: true, t: 60, estado: "calificado", ans: null, preguntas: [], sesion: null, iniciadaEn: null, venceEn: null });
    db().solicitudes.push({ id: 1, u: dora, s: CURSO, estado: "pendiente", f: "10/12/2026" });

    const libro = await listGradebook(CURSO);
    expect(libro.filter((r) => [carla, dora].includes(r.u)).map((r) => [r.nombre, r.correo, r.nota])).toEqual([
      ["Carla Ficticia", "persona3@ficticio.test", 9],
      ["persona4@ficticio.test", "persona4@ficticio.test", null],
    ]);
    expect((await adminEnrollments({ q: "carla" })).items.map((e) => [e.nombre, e.correo])).toEqual([["Carla Ficticia", "persona3@ficticio.test"]]);
    expect((await listAttempts({ q: "persona3@" })).map((a) => a.nombre)).toEqual(["Carla Ficticia"]);
    expect((await listRequests()).map((r) => r.nombre)).toEqual(["persona4@ficticio.test"]);
    expect((await listStudents({ q: "ficticia", curso: CURSO })).map((a) => [a.nombre, a.cursos])).toContainEqual(["Carla Ficticia", 1]);
    expect((await studentDetail("persona3@ficticio.test")).cursos).toMatchObject([{ s: CURSO, nota: 9, intentos: [{ nota: 9 }] }]);
    const csv = await reportCsv("alumno");
    expect(csv).toContain("Carla Ficticia");
    for (const id of [carla, dora]) expect(csv).not.toContain(id);

    /* Todo lo que ve la administración es de cuentas reales. */
    const todos = [...(await listGradebook()), ...(await adminEnrollments({})).items, ...(await listAttempts({})), ...(await listRequests())];
    expect(todos.every((r) => esCuentaId(r.u) && !esCuentaId(r.nombre))).toBe(true);
  });
});
