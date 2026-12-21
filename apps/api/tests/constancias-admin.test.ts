/* Constancias en el administrador (decisión del 10/12/2026): emitidas y diseños, separados en cursos y webinars. Sin
   emitir ni revocar a mano. Demo (memoria) por HTTP y Supabase con PGlite como kiron_api; solo datos ficticios. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { WebinarCreateRequest } from "@kiron/shared";
import { setClock } from "../src/lib/clock";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { asignarDiseno, crearDiseno, editarDiseno, listarDisenos, listarEmitidas, listarOpciones } from "../src/modules/constancias/admin";
import type { AlmacenDisenos } from "../src/modules/constancias/disenos-storage";
import { documentoAdmin, myCertificates, SIN_DISENO, type OpcionesConstancias } from "../src/modules/constancias/service";
import { createWebinar, register } from "../src/modules/webinars/service";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";
import { admin, call, useDemo } from "./helpers";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

describe("constancias en el administrador (demo)", () => {
  useDemo();

  it("solo el administrador entra", async () => {
    expect((await call("GET", "/api/admin/constancias/cursos", { role: "mvz" })).status).toBe(403);
    expect((await call("GET", "/api/admin/constancias/otros", { role: "admin" })).status).toBe(400);
  });

  it("emitidas separadas en cursos y webinars, con búsqueda por folio o nombre y filtro por curso", async () => {
    const cursos = (await admin.get("/constancias/cursos")).body;
    const webinars = (await admin.get("/constancias/webinars")).body;
    expect(cursos.demo).toBe(true);
    expect(cursos.filas.length).toBeGreaterThan(0);
    expect(cursos.filas.every((f: { tipo: string }) => f.tipo !== "webinar")).toBe(true);
    expect(webinars.filas.every((f: { tipo: string }) => f.tipo === "webinar")).toBe(true);
    expect((await admin.get("/constancias/cursos?buscar=ki-2026-001234")).body.filas.map((f: { folio: string }) => f.folio)).toEqual(["KI-2026-001234"]);
    expect((await admin.get("/constancias/cursos?buscar=laura")).body.filas.length).toBeGreaterThan(0);
    const porRef = (await admin.get("/constancias/cursos?ref=inmunologia")).body;
    expect(porRef.filas.every((f: { ref: string }) => f.ref === "inmunologia")).toBe(true);
    /* Orden: de la más reciente a la más antigua. */
    const fechas = cursos.filas.map((f: { fecha: string }) => f.fecha.split("/").reverse().join(""));
    expect([...fechas].sort().reverse()).toEqual(fechas);
  });

  it("descarga cualquier constancia por folio", async () => {
    const d = (await admin.get("/constancias/folio/KI-2026-001234")).body;
    expect(d.datos).toMatchObject({ nombre: "Laura Méndez", folio: "KI-2026-001234" });
    expect((await admin.get("/constancias/folio/KI-2026-999999")).status).toBe(404);
  });

  it("sube un diseño de webinar, acomoda el nombre y lo asigna: las emitidas sin diseño lo toman", async () => {
    expect((await admin.get("/constancias/webinars/disenos")).body).toEqual([]);
    const alta = await admin.post("/constancias/webinars/disenos", { nombre: "Webinar de diciembre", imagen: PNG, ancho: 1650, alto: 1275 });
    expect(alta.status).toBe(201);
    expect(alta.body).toMatchObject({ nombre: "Webinar de diciembre", tipo: "webinar", aspecto: 1.2941, usos: [], emitidas: 0 });
    expect(alta.body.imagen).toMatch(/^data:image\/png;base64,/);
    const clave = alta.body.clave as string;
    /* No aparece en los diseños de cursos. */
    expect((await admin.get("/constancias/cursos/disenos")).body.some((d: { clave: string }) => d.clave === clave)).toBe(false);

    const ed = await admin.patch(`/constancias/disenos/${clave}`, { caja: { x: 40, y: 52.5, w: 55, tam: 30, peso: 600, color: "#1f3f8f" } });
    expect(ed.body.caja).toEqual({ x: 40, y: 52.5, w: 55, tam: 30, peso: 600, color: "#1f3f8f" });
    expect((await admin.patch(`/constancias/disenos/${clave}`, { caja: { color: "rojo" } })).status).toBe(400);

    const opciones = (await admin.get("/constancias/webinars/opciones")).body as Array<{ ref: string; emitidas: number }>;
    const conEmitidas = opciones.find((x) => x.ref === "gabapentina-neurologia-canina")!;
    expect(conEmitidas.emitidas).toBeGreaterThan(0);
    const asig = await admin.put(`/constancias/disenos/${clave}/usos`, { refs: [conEmitidas.ref] });
    expect(asig.body.actualizadas).toBe(conEmitidas.emitidas);
    expect(asig.body.diseno.usos).toEqual([{ ref: conEmitidas.ref, titulo: expect.any(String), emitidas: conEmitidas.emitidas, diseno: clave }]);
    expect((await admin.get("/constancias/webinars?ref=gabapentina-neurologia-canina")).body.filas[0].diseno).toBe(clave);
    expect((await admin.put(`/constancias/disenos/${clave}/usos`, { refs: ["no-existe"] })).status).toBe(404);
    /* Un curso no se asigna a un diseño de webinar. */
    expect((await admin.put(`/constancias/disenos/${clave}/usos`, { refs: ["inmunologia"] })).status).toBe(404);
  });

  it("rechaza imágenes que no son JPG, PNG o WebP", async () => {
    const gif = "data:image/png;base64," + Buffer.from("GIF89a-no-es-png").toString("base64");
    expect((await admin.post("/constancias/cursos/disenos", { nombre: "X", imagen: gif, ancho: 1650, alto: 1275 })).status).toBe(400);
    expect((await admin.post("/constancias/cursos/disenos", { nombre: "X", imagen: PNG, ancho: 10, alto: 1275 })).status).toBe(400);
  });
});

/* ---------- Supabase ---------- */
let t: TestDb;
let ana: string;
let beto: string;
const subidas: string[] = [];
const borradas: string[] = [];
const almacen: AlmacenDisenos = {
  subir: async (ruta) => void subidas.push(ruta),
  borrar: async (ruta) => void borradas.push(ruta),
};
const o: OpcionesConstancias = { persistente: () => true, marca: "kiron", disenos: "https://almacen.ficticio.test/constancias", almacenDisenos: almacen };
const ow = { asistenciaSimulada: false, persistente: () => true, marca: "kiron" as const, flyers: null, webBase: "https://web.ficticio.test" };
const webinar = (extra: Partial<WebinarCreateRequest> = {}): WebinarCreateRequest => ({
  titulo: "Dermatitis atópica",
  tituloEn: "Atopic dermatitis",
  grado: "DRA.",
  ponente: "Ponente Ficticia",
  fecha: "2026-12-10",
  hora: "20:00",
  duracion: 90,
  umbral: 45,
  slug: "dermatitis-atopica",
  modo: "zoom",
  zoom: "https://zoom.us/j/81234567890",
  publicado: true,
  ...extra,
});
const comoSuper = async <T>(fn: () => Promise<T>) => {
  await t.pg.exec("reset role");
  try {
    return await fn();
  } finally {
    await t.pg.exec("set role kiron_api");
  }
};
const falla = async (p: Promise<unknown>) => {
  const e = await p.catch((x: unknown) => x);
  expect(e).toBeInstanceOf(HttpError);
  return e as HttpError;
};

describe("constancias en el administrador (Supabase)", () => {
  beforeAll(async () => {
    t = await createTestDb();
    ana = await fakeAccount(t.pg, 1);
    beto = await fakeAccount(t.pg, 2);
    await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Ana Ficticia López'), ($2, 'kiron', 'Beto Ficticio')", [ana, beto]);
    await t.pg.query(
      `insert into public.constancias (folio, cuenta_id, marca, tipo, ref, titulo, fecha, origen, plantilla) values
        ('ab12cd34ef56ab78', $1, 'kiron', 'diplomado', 'diplomado-inmunologia', 'Diplomado de Inmunología', '2026-06-10', 'migrada', null),
        ('cd34ef56ab78cd90', $2, 'kiron', 'curso', 'oftalmologia', 'Oftalmología', '2025-03-01', 'migrada', null)`,
      [ana, beto],
    );
    await t.pg.exec("set role kiron_api");
    setDbForTests(t.db);
    setClock(() => new Date("2026-11-26T18:00:00Z"));
    await createWebinar(webinar(), ow);
    await register(ana, "dermatitis-atopica", ow);
    await register(beto, "dermatitis-atopica", ow);
    setClock(() => new Date("2026-12-11T18:00:00Z"));
    await myCertificates(ana, o);
  }, 60_000);
  afterAll(async () => {
    setDbForTests(null);
    setClock(null);
    await t?.close();
  });
  beforeEach(() => {
    subidas.length = 0;
    borradas.length = 0;
  });

  it("lista las emitidas por grupo con nombre y correo, busca y filtra", async () => {
    const cursos = await listarEmitidas("cursos", {}, o);
    expect(cursos).toMatchObject({ total: 2, demo: false });
    expect(cursos.filas[0]).toEqual({
      folio: "ab12cd34ef56ab78",
      tipo: "diplomado",
      ref: "diplomado-inmunologia",
      titulo: "Diplomado de Inmunología",
      fecha: "10/06/2026",
      nombre: "Ana Ficticia López",
      correo: "persona1@ficticio.test",
      diseno: null,
    });
    const webinars = await listarEmitidas("webinars", {}, o);
    expect(webinars.filas.map((f) => f.nombre)).toEqual(["Ana Ficticia López"]);
    expect((await listarEmitidas("cursos", { buscar: "persona2@" }, o)).filas.map((f) => f.folio)).toEqual(["cd34ef56ab78cd90"]);
    expect((await listarEmitidas("cursos", { buscar: "AB12CD34EF56AB78" }, o)).total).toBe(1);
    expect((await listarEmitidas("cursos", { buscar: "beto" }, o)).total).toBe(1);
    expect((await listarEmitidas("cursos", { ref: "oftalmologia" }, o)).filas.map((f) => f.ref)).toEqual(["oftalmologia"]);
    expect((await listarEmitidas("cursos", { pagina: 2 }, o)).filas).toEqual([]);
  });

  it("opciones: webinars de la plataforma y cursos que solo tienen constancias migradas", async () => {
    expect(await listarOpciones("webinars", o)).toEqual([{ ref: "dermatitis-atopica", titulo: "Dermatitis atópica", emitidas: 1, diseno: null }]);
    expect((await listarOpciones("cursos", o)).map((x) => [x.ref, x.emitidas])).toEqual([
      ["diplomado-inmunologia", 1],
      ["oftalmologia", 1],
    ]);
  });

  it("sube un diseño a Storage, acomoda el nombre y lo asigna al webinar: emitidas y nuevas lo usan", async () => {
    const d = await crearDiseno("webinars", { nombre: "Webinar de diciembre", imagen: PNG, ancho: 1650, alto: 1275 }, o);
    expect(subidas).toEqual([`kiron/${d.clave}.png`]);
    expect(d).toMatchObject({ tipo: "webinar", aspecto: 1.2941, imagen: `https://almacen.ficticio.test/constancias/kiron/${d.clave}.png`, usos: [], emitidas: 0 });
    expect((await listarDisenos("cursos", o)).some((x) => x.clave === d.clave)).toBe(false);

    const e = await editarDiseno(d.clave, { nombre: "Webinar 10/12", caja: { x: 41.5, tam: 28, color: "#1f3f8f" } }, o);
    expect(e).toMatchObject({ nombre: "Webinar 10/12", caja: { x: 41.5, y: 38, w: 70, tam: 28, peso: 700, color: "#1f3f8f" } });
    expect((await falla(editarDiseno("no_existe", { nombre: "X" }, o))).status).toBe(404);

    const r = await asignarDiseno(d.clave, ["dermatitis-atopica"], o);
    expect(r.actualizadas).toBe(1);
    expect(r.diseno.usos).toEqual([{ ref: "dermatitis-atopica", titulo: "Dermatitis atópica", emitidas: 1, diseno: d.clave }]);
    /* La constancia de Beto se emite después: copia el diseño del webinar. */
    const [nueva] = await myCertificates(beto, o);
    expect((await documentoAdmin(nueva!.folio, o)).imagen).toBe(`https://almacen.ficticio.test/constancias/kiron/${d.clave}.png`);
    expect((await listarEmitidas("webinars", {}, o)).filas.every((f) => f.diseno === d.clave)).toBe(true);

    /* Quitarlo: el webinar vuelve al diseño por defecto para las nuevas; las emitidas conservan el suyo. */
    const sin = await asignarDiseno(d.clave, [], o);
    expect(sin.actualizadas).toBe(0);
    expect(sin.diseno.usos.map((u) => u.emitidas)).toEqual([2]);
    expect((await listarOpciones("webinars", o))[0]!.diseno).toBeNull();
    /* Un diseño de webinar no se asigna a cursos. */
    expect((await falla(asignarDiseno(d.clave, ["oftalmologia"], o))).status).toBe(404);
  });

  it("sin Storage no sube el diseño", async () => {
    expect((await falla(crearDiseno("cursos", { nombre: "X", imagen: PNG, ancho: 1650, alto: 1275 }, { ...o, almacenDisenos: null }))).status).toBe(503);
  });

  it("documento por folio para descargar desde el administrador", async () => {
    /* Sin diseño asignado tampoco el administrador abre un documento genérico de ejemplo. */
    expect((await falla(documentoAdmin("cd34ef56ab78cd90", o))).message).toBe(SIN_DISENO);
    await comoSuper(() =>
      t.pg.query(
        `insert into public.plantillas_constancia (marca, clave, nombre, tipo, imagen_ruta, ancho, alto, nombre_x, nombre_y, nombre_ancho, nombre_tam, nombre_peso, nombre_color)
         values ('kiron', 'curso_doc_admin', 'Diseño ficticio', 'curso', 'kiron/curso_doc_admin.jpg', 1650, 1275, 50, 40, 60, 24, 700, '#1f3f8f') on conflict do nothing`,
      ),
    );
    await comoSuper(() => t.pg.exec("update public.constancias set plantilla = 'curso_doc_admin' where folio = 'cd34ef56ab78cd90'"));
    expect((await documentoAdmin("cd34ef56ab78cd90", o)).datos).toEqual({ nombre: "Beto Ficticio", curso: "Oftalmología", fecha: "01/03/2025", folio: "cd34ef56ab78cd90" });
    expect((await falla(documentoAdmin("KI-2026-999999", o))).status).toBe(404);
  });
});
