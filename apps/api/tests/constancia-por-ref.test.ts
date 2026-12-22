/* Constancia de cada curso o webinar (decisión del 10/12/2026, 20261226000000_constancia_vertical.sql): plantilla
   horizontal (con la que se emite) y vertical opcional que el médico elige al descargar. Demo por HTTP y Supabase con
   PGlite como kiron_api; solo datos ficticios. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { WebinarCreateRequest } from "@kiron/shared";
import { setClock } from "../src/lib/clock";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { borrarDiseno, constanciaDeRef, editarDiseno, listarDisenos, listarOpciones, quitarVertical, subirDisenoRef } from "../src/modules/constancias/admin";
import type { AlmacenDisenos } from "../src/modules/constancias/disenos-storage";
import { myCertificateDocument, myCertificates, type OpcionesConstancias } from "../src/modules/constancias/service";
import { createWebinar, register } from "../src/modules/webinars/service";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";
import { admin, call, useDemo } from "./helpers";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const H = { imagen: PNG, ancho: 1650, alto: 1275 };
const V = { imagen: PNG, ancho: 1275, alto: 1650 };

describe("constancia de cada curso o webinar (demo)", () => {
  useDemo();

  it("horizontal y vertical con su propia plantilla; cada una valida su orientación", async () => {
    const ini = (await admin.get("/constancias/cursos/de/inmunologia")).body;
    expect(ini).toMatchObject({ grupo: "cursos", ref: "inmunologia", vertical: null });
    expect(ini.emitidas).toBeGreaterThan(0);

    expect((await admin.post("/constancias/cursos/de/inmunologia/horizontal", V)).status).toBe(400);
    expect((await admin.post("/constancias/cursos/de/inmunologia/vertical", H)).status).toBe(400);
    expect((await admin.post("/constancias/cursos/de/no-existe/horizontal", H)).status).toBe(404);
    expect((await admin.post("/constancias/cursos/de/inmunologia/diagonal", H)).status).toBe(400);

    const h = await admin.post("/constancias/cursos/de/inmunologia/horizontal", H);
    expect(h.status).toBe(201);
    expect(h.body.horizontal).toMatchObject({ tipo: "curso", aspecto: 1.2941 });
    expect(h.body.horizontal.nombre).toMatch(/ · Horizontal$/);
    const v = await admin.post("/constancias/cursos/de/inmunologia/vertical", V);
    expect(v.body.vertical).toMatchObject({ tipo: "curso", aspecto: 0.7727 });
    expect(v.body.horizontal.clave).toBe(h.body.horizontal.clave);

    /* El espacio del nombre de la vertical se edita como cualquier diseño. */
    const ed = await admin.patch(`/constancias/disenos/${v.body.vertical.clave}`, { caja: { y: 60, tam: 34, color: "#577f00" } });
    expect(ed.body.caja).toMatchObject({ y: 60, tam: 34, color: "#577f00" });
    expect((await admin.get("/constancias/cursos/opciones")).body.find((x: { ref: string }) => x.ref === "inmunologia")).toMatchObject({ vertical: v.body.vertical.clave });

    /* El médico ve que hay vertical y la descarga con su plantilla; la horizontal sigue igual. */
    const mias = (await call("GET", "/api/me/constancias", { role: "mvz" })).body as Array<{ folio: string; ref: string; vertical?: boolean }>;
    expect(mias.find((c) => c.ref === "inmunologia")!.vertical).toBe(true);
    expect(mias.filter((c) => c.ref !== "inmunologia").every((c) => c.vertical === undefined)).toBe(true);
    const folio = mias.find((c) => c.ref === "inmunologia")!.folio;
    const doc = (await call("GET", `/api/me/constancias/${folio}?orientacion=vertical`, { role: "mvz" })).body;
    expect(doc.plantilla).toMatchObject({ id: v.body.vertical.clave, aspecto: 0.7727 });
    expect(doc.plantilla.vars.nombre).toMatchObject({ y: 60, size: 34, color: "#577f00" });
    expect(doc.datos.folio).toBe(folio);

    /* Quitar la vertical: vuelve a solo horizontal. */
    const sin = await call("DELETE", "/api/admin/constancias/cursos/de/inmunologia/vertical", { role: "admin" });
    expect(sin.body.vertical).toBeNull();
    expect((await call("GET", `/api/me/constancias/${folio}?orientacion=vertical`, { role: "mvz" })).status).toBe(404);
  });

  it("sin plantilla la de por defecto es la vertical; la primera vertical que se sube es con la que se emiten (21/12/2026)", async () => {
    const sinDiseno = (await admin.get("/constancias/webinars/opciones")).body.find((x: { diseno: unknown }) => !x.diseno) as { ref: string } | undefined;
    expect(sinDiseno).toBeDefined();
    const ini = (await admin.get(`/constancias/webinars/de/${sinDiseno!.ref}`)).body;
    expect(ini).toMatchObject({ porDefecto: "vertical", horizontal: null, vertical: null });
    const v = (await admin.post(`/constancias/webinars/de/${sinDiseno!.ref}/vertical`, V)).body;
    expect(v).toMatchObject({ porDefecto: "vertical", horizontal: null });
    const opcion = (await admin.get("/constancias/webinars/opciones")).body.find((x: { ref: string }) => x.ref === sinDiseno!.ref);
    expect(opcion.diseno).toBe(v.vertical.clave);
  });

  it("una plantilla por defecto vertical (webinars migrados) va en Vertical; una horizontal nueva la deja como alterna", async () => {
    const alta = await admin.post("/constancias/cursos/disenos", { ...V, nombre: "Migrada vertical" });
    expect(alta.status).toBe(201);
    await admin.put(`/constancias/disenos/${alta.body.clave}/usos`, { refs: ["inmunologia"] });
    const ini = (await admin.get("/constancias/cursos/de/inmunologia")).body;
    expect(ini).toMatchObject({ porDefecto: "vertical", horizontal: null });
    expect(ini.vertical.clave).toBe(alta.body.clave);

    /* Otra vertical reemplaza a la de por defecto (y la toman las emitidas). */
    const v = (await admin.post("/constancias/cursos/de/inmunologia/vertical", V)).body;
    expect(v).toMatchObject({ porDefecto: "vertical", horizontal: null });
    expect(v.vertical.clave).not.toBe(alta.body.clave);
    expect(v.actualizadas).toBeGreaterThan(0);

    /* Una horizontal pasa a ser la de por defecto; la vertical queda como versión alterna. */
    const h = (await admin.post("/constancias/cursos/de/inmunologia/horizontal", H)).body;
    expect(h.porDefecto).toBe("horizontal");
    expect(h.horizontal.aspecto).toBeGreaterThan(1);
    expect(h.vertical.clave).toBe(v.vertical.clave);
  });

  it("borra un diseño sin emitir y lo quita del curso; con emitidas no se borra", async () => {
    const r = (await admin.post("/constancias/cursos/de/inmunologia/vertical", V)).body;
    const clave = r.vertical.clave as string;
    expect((await call("DELETE", `/api/admin/constancias/disenos/${clave}`, { role: "admin" })).status).toBe(204);
    expect((await admin.get("/constancias/cursos/disenos")).body.some((d: { clave: string }) => d.clave === clave)).toBe(false);
    expect((await admin.get("/constancias/cursos/de/inmunologia")).body.vertical).toBeNull();
    expect((await call("DELETE", `/api/admin/constancias/disenos/${clave}`, { role: "admin" })).status).toBe(404);

    const usados = (await admin.get("/constancias/cursos/disenos")).body.filter((d: { emitidas: number }) => d.emitidas > 0);
    expect(usados.length).toBeGreaterThan(0);
    const no = await call("DELETE", `/api/admin/constancias/disenos/${usados[0].clave}`, { role: "admin" });
    expect(no.status).toBe(409);
    expect(no.body.error).toMatch(/ya tiene constancias emitidas/);
    expect((await call("DELETE", `/api/admin/constancias/disenos/${clave}`, { role: "mvz" })).status).toBe(403);
  });

  it("solo el administrador", async () => {
    expect((await call("GET", "/api/admin/constancias/webinars/de/x", { role: "mvz" })).status).toBe(403);
  });
});

/* ---------- Supabase ---------- */
let t: TestDb;
let ana: string;
const almacen: AlmacenDisenos = { subir: async () => undefined, borrar: async () => undefined };
const o: OpcionesConstancias = { persistente: () => true, marca: "kiron", disenos: "https://almacen.ficticio.test/constancias", almacenDisenos: almacen };
const ow = { asistenciaSimulada: false, persistente: () => true, marca: "kiron" as const, flyers: null, webBase: "https://web.ficticio.test" };
const webinar: WebinarCreateRequest = {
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
};
const falla = async (p: Promise<unknown>) => {
  const e = await p.catch((x: unknown) => x);
  expect(e).toBeInstanceOf(HttpError);
  return e as HttpError;
};

describe("constancia de cada curso o webinar (Supabase)", () => {
  beforeAll(async () => {
    t = await createTestDb();
    ana = await fakeAccount(t.pg, 1);
    await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Ana Ficticia López')", [ana]);
    await t.pg.exec("set role kiron_api");
    setDbForTests(t.db);
    setClock(() => new Date("2026-11-26T18:00:00Z"));
    await createWebinar(webinar, ow);
    await register(ana, "dermatitis-atopica", ow);
    setClock(() => new Date("2026-12-11T18:00:00Z"));
  }, 60_000);
  afterAll(async () => {
    setDbForTests(null);
    setClock(null);
    await t?.close();
  });

  it("horizontal: se emite con ella; vertical: el médico la descarga con la plantilla vigente", async () => {
    expect(await constanciaDeRef("webinars", "dermatitis-atopica", o)).toMatchObject({ titulo: "Dermatitis atópica", horizontal: null, vertical: null });
    const h = await subirDisenoRef("webinars", "dermatitis-atopica", "horizontal", H, o);
    expect(h.horizontal!.nombre).toBe("Dermatitis atópica · Horizontal");
    const [c] = await myCertificates(ana, o);
    expect(c!.vertical).toBeUndefined();
    expect((await myCertificateDocument(ana, c!.folio, o)).plantilla!.id).toBe(h.horizontal!.clave);
    expect((await falla(myCertificateDocument(ana, c!.folio, o, "vertical"))).status).toBe(404);

    expect((await falla(subirDisenoRef("webinars", "dermatitis-atopica", "vertical", H, o))).status).toBe(400);
    const v = await subirDisenoRef("webinars", "dermatitis-atopica", "vertical", V, o);
    expect(v.vertical).toMatchObject({ nombre: "Dermatitis atópica · Vertical", aspecto: 0.7727 });
    expect((await listarOpciones("webinars", o))[0]).toMatchObject({ diseno: h.horizontal!.clave, vertical: v.vertical!.clave });
    expect((await myCertificates(ana, o))[0]!.vertical).toBe(true);
    const doc = await myCertificateDocument(ana, c!.folio, o, "vertical");
    expect(doc.plantilla).toMatchObject({ id: v.vertical!.clave, orientacion: "vertical" });
    expect(doc.imagen).toBe(`https://almacen.ficticio.test/constancias/kiron/${v.vertical!.clave}.png`);

    expect((await quitarVertical("webinars", "dermatitis-atopica", o)).vertical).toBeNull();
    expect((await myCertificates(ana, o))[0]!.vertical).toBeUndefined();
    expect((await falla(constanciaDeRef("webinars", "no-existe", o))).status).toBe(404);
  });

  it("cambiar la horizontal: las ya emitidas toman la nueva, con el espacio del nombre de la anterior", async () => {
    const antes = (await constanciaDeRef("webinars", "dermatitis-atopica", o)).horizontal!;
    await editarDiseno(antes.clave, { caja: { y: 61, tam: 30, color: "#689901" } }, o);
    const [c] = await myCertificates(ana, o);
    expect((await myCertificateDocument(ana, c!.folio, o)).plantilla!.id).toBe(antes.clave);

    const r = await subirDisenoRef("webinars", "dermatitis-atopica", "horizontal", H, o);
    expect(r.actualizadas).toBe(1);
    expect(r.horizontal!.clave).not.toBe(antes.clave);
    expect(r.horizontal!.caja).toMatchObject({ y: 61, tam: 30, color: "#689901" });
    const doc = await myCertificateDocument(ana, c!.folio, o);
    expect(doc.plantilla!.id).toBe(r.horizontal!.clave);
    expect(doc.constancia.folio).toBe(c!.folio);
    /* La anterior se queda en Diseños, sin emitidas: ya se puede borrar. */
    expect((await listarDisenos("webinars", o)).find((d) => d.clave === antes.clave)).toMatchObject({ emitidas: 0, usos: [] });
  });

  it("borrar: sin emitidas se va de la base y de Storage; con emitidas no", async () => {
    const borradas: string[] = [];
    const oB: OpcionesConstancias = { ...o, almacenDisenos: { subir: async () => undefined, borrar: async (r) => void borradas.push(r) } };
    const v = await subirDisenoRef("webinars", "dermatitis-atopica", "vertical", V, oB);
    await borrarDiseno(v.vertical!.clave, oB);
    expect(borradas).toEqual([`kiron/${v.vertical!.clave}.png`]);
    expect((await constanciaDeRef("webinars", "dermatitis-atopica", oB)).vertical).toBeNull();
    expect((await falla(borrarDiseno(v.vertical!.clave, oB))).status).toBe(404);

    /* La horizontal ya se usó para emitir la constancia de Ana. */
    const h = (await constanciaDeRef("webinars", "dermatitis-atopica", oB)).horizontal!;
    expect(h.emitidas).toBeGreaterThan(0);
    expect((await falla(borrarDiseno(h.clave, oB))).status).toBe(409);
    expect((await listarDisenos("webinars", oB)).some((d) => d.clave === h.clave)).toBe(true);
  });

  it("la base rechaza una vertical más ancha que alta o de otro grupo", async () => {
    const h = await subirDisenoRef("webinars", "dermatitis-atopica", "horizontal", H, o);
    const e = await t.pg
      .query("select public.admin_diseno_vertical('kiron', 'webinars', 'dermatitis-atopica', $1)", [h.horizontal!.clave])
      .then(() => null, (x: Error) => x.message);
    expect(e).toMatch(/más alta que ancha/);
    const g = await t.pg
      .query("select public.admin_diseno_vertical('kiron', 'cursos', 'x', $1)", [h.horizontal!.clave])
      .then(() => null, (x: Error) => x.message);
    expect(g).toMatch(/grupo inválido/);
  });
});
