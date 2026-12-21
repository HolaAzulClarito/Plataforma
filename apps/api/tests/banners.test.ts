/* Banners del inicio y su biblioteca (20261230000000_banners.sql): en demo (memoria) y con sesión real (PGlite como
   kiron_api + Storage en memoria). Imágenes ficticias de pocos bytes con la firma correcta. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BANNERS_MAX, mxToIso, sumarDiasIso, type Banner, type BannerImagen, type WebinarSummary } from "@kiron/shared";
import { setClock } from "../src/lib/clock";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import type { AlmacenBanners } from "../src/modules/banners/almacen";
import {
  bannersAdmin,
  bannersPublicos,
  biblioteca,
  borrarBanner,
  borrarImagen,
  crearBanner,
  editarBanner,
  IMAGEN_EN_USO,
  IMAGEN_NO_DISPONIBLE,
  LIMITE_BANNERS,
  ordenarBanners,
  subirImagen,
  type OpcionesBanners,
} from "../src/modules/banners/service";
import { createTestDb, type TestDb } from "./db/pglite";
import { admin, call, useDemo } from "./helpers";

const WEBP = "data:image/webp;base64," + Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "latin1").toString("base64");
const DISFRAZADO = "data:image/webp;base64," + Buffer.from("GIF89a-no-es-webp").toString("base64");
const subida = (nombre = "Vibix", imagen = WEBP) => ({ nombre, imagen, ancho: 2400, alto: 900 });
const ENC = { ajuste: "completa" as const, x: 30, y: 70, zoom: 140, fondo: "#F4F8EC" };
const ENC_M = { ajuste: "rellenar" as const, x: 65, y: 20, zoom: 110, fondo: "#000000" };

describe("banners en demo", () => {
  useDemo();
  const subir = async (nombre?: string) => (await admin.post<BannerImagen>("/banners/biblioteca", subida(nombre))).body;

  it("la biblioteca junta subidas, flyers de webinars y portadas de cursos", async () => {
    const img = await subir();
    expect(img).toMatchObject({ origen: "subida", nombre: "Vibix", ancho: 2400, enUso: 0 });
    expect(img.ref).toBe(`subida:${img.id}`);
    const lib = (await admin.get<BannerImagen[]>("/banners/biblioteca")).body;
    expect(lib[0]!.ref).toBe(img.ref);
    expect(lib.some((i) => i.origen === "webinar" && i.ref === "webinar:proximo")).toBe(true);
    expect(lib.some((i) => i.origen === "curso" && i.id === null)).toBe(true);
    expect((await admin.post("/banners/biblioteca", subida("x", DISFRAZADO))).status).toBe(400);
  });

  it("el banner reutiliza una imagen de la biblioteca con su encuadre; el público ve solo los publicados", async () => {
    const img = await subir();
    const curso = (await admin.get<BannerImagen[]>("/banners/biblioteca")).body.find((i) => i.origen === "curso")!;
    const a = await admin.post<Banner>("/banners", { titulo: "Uno", enlace: "/productos", publicado: true, imagen: img.ref, encuadre: ENC });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ imagenRef: img.ref, imagen: WEBP, encuadre: { ...ENC, fondo: "#f4f8ec" }, orden: 0 });
    await admin.post("/banners", { titulo: "Dos", imagen: curso.ref });
    const b = await admin.post<Banner>("/banners", { titulo: "Tres", publicado: true, enlace: "", imagen: curso.ref, imagenMovil: img.ref, encuadreMovil: ENC_M });
    expect(b.body).toMatchObject({ enlace: null, imagen: curso.url, imagenMovil: WEBP, encuadre: { ajuste: "rellenar", x: 50, y: 50, zoom: 100 }, encuadreMovil: ENC_M });
    expect((await call("GET", "/api/banners")).body.map((x: Banner) => x.titulo)).toEqual(["Uno", "Tres"]);
    const lib = (await admin.get<BannerImagen[]>("/banners/biblioteca")).body;
    expect(lib.find((i) => i.ref === img.ref)!.enUso).toBe(2);
  });

  it("valida imagen, enlace, encuadre y el máximo", async () => {
    const img = await subir();
    const ok = { titulo: "T", imagen: img.ref };
    expect((await admin.post("/banners", { ...ok, imagen: "subida:00000000-0000-0000-0000-000000000000" })).body.error).toBe(IMAGEN_NO_DISPONIBLE);
    expect((await admin.post("/banners", { ...ok, imagen: "https://otro.sitio/x.webp" })).status).toBe(400);
    expect((await admin.post("/banners", { ...ok, enlace: "javascript:alert(1)" })).status).toBe(400);
    expect((await admin.post("/banners", { ...ok, enlace: "//otro.sitio" })).status).toBe(400);
    expect((await admin.post("/banners", { ...ok, encuadre: { ...ENC, zoom: 400 } })).status).toBe(400);
    expect((await admin.post("/banners", { ...ok, encuadre: { ...ENC, fondo: "red" } })).status).toBe(400);
    for (let i = 0; i < BANNERS_MAX; i++) expect((await admin.post("/banners", ok)).status).toBe(201);
    const extra = await admin.post("/banners", ok);
    expect(extra.status).toBe(409);
    expect(extra.body.error).toBe(LIMITE_BANNERS);
  });

  it("edita, reordena y borra; la imagen en uso no se quita de la biblioteca", async () => {
    const img = await subir();
    const otra = await subir("Otra");
    const a = (await admin.post<Banner>("/banners", { titulo: "A", imagen: img.ref })).body;
    const b = (await admin.post<Banner>("/banners", { titulo: "B", imagen: img.ref })).body;
    const e = await admin.patch<Banner>(`/banners/${a.id}`, { publicado: true, imagen: otra.ref, encuadre: ENC });
    expect(e.body).toMatchObject({ titulo: "A", publicado: true, imagenRef: otra.ref, encuadre: { zoom: 140 } });
    const m = await admin.patch<Banner>(`/banners/${a.id}`, { imagenMovil: img.ref, encuadreMovil: ENC_M });
    expect(m.body).toMatchObject({ imagenMovilRef: img.ref, encuadre: { zoom: 140 }, encuadreMovil: ENC_M });
    expect((await admin.patch<Banner>(`/banners/${a.id}`, { imagenMovil: null })).body.imagenMovil).toBeNull();
    expect((await admin.put<Banner[]>("/banners/orden", { ids: [b.id, a.id] })).body.map((x) => x.titulo)).toEqual(["B", "A"]);
    expect((await admin.put("/banners/orden", { ids: [b.id] })).status).toBe(400);
    const enUso = await admin.del(`/banners/biblioteca/${img.id}`);
    expect(enUso.status).toBe(409);
    expect(enUso.body.error).toBe(IMAGEN_EN_USO);
    expect((await admin.del(`/banners/${b.id}`)).status).toBe(204);
    expect((await admin.del(`/banners/biblioteca/${img.id}`)).status).toBe(204);
    expect((await admin.del(`/banners/${b.id}`)).status).toBe(404);
    expect((await admin.get("/banners")).body).toHaveLength(1);
  });

  it("caducidad (K-25): de webinar, el día siguiente; los demás a los 6 meses; el vencido no sale en el inicio", async () => {
    setClock(() => new Date("2026-12-21T18:00:00Z"));
    try {
      const img = await subir();
      const otro = await admin.post<Banner>("/banners", { titulo: "Producto", publicado: true, imagen: img.ref });
      expect(otro.body).toMatchObject({ vence: "2027-06-21", vencido: false });
      const w = ((await call("GET", "/api/webinars")).body as WebinarSummary[])[0]!;
      const web = await admin.post<Banner>("/banners", { titulo: "Webinar", publicado: true, enlace: `https://kiron.test/webinar/${w.slug}`, imagen: img.ref });
      expect(web.body.vence).toBe(sumarDiasIso(mxToIso(w.fecha), 1));
      const sinFecha = await admin.post<Banner>("/banners", { titulo: "Fijo", publicado: true, imagen: img.ref, vence: null });
      expect(sinFecha.body).toMatchObject({ vence: null, vencido: false });
      const viejo = await admin.patch<Banner>(`/banners/${otro.body.id}`, { vence: "2026-12-21" });
      expect(viejo.body).toMatchObject({ vence: "2026-12-21", vencido: true });
      const publicos = (await call("GET", "/api/banners")).body.map((x: Banner) => x.titulo);
      expect(publicos).not.toContain("Producto");
      expect(publicos).toContain("Fijo");
      expect((await admin.get<Banner[]>("/banners")).body.find((x) => x.titulo === "Producto")).toMatchObject({ vencido: true });
      expect((await admin.patch(`/banners/${otro.body.id}`, { vence: "21/12/2026" })).status).toBe(400);
    } finally {
      setClock(null);
    }
  });

  it("solo el administrador los gestiona", async () => {
    expect((await call("POST", "/api/admin/banners/biblioteca", { role: "mvz", body: subida() })).status).toBe(403);
    expect((await call("GET", "/api/admin/banners")).status).toBe(401);
  });
});

describe("banners con sesión real", () => {
  let t: TestDb;
  let archivos: Map<string, string>;
  const almacen: AlmacenBanners = {
    subir: async (ruta, f) => {
      archivos.set(ruta, f.mime);
    },
    borrar: async (ruta) => {
      archivos.delete(ruta);
    },
    url: (ruta) => `https://storage.ficticio.test/banners/${ruta}`,
  };
  const o: OpcionesBanners = { persistente: () => true, marca: "kiron", almacen, webinars: { asistenciaSimulada: false, persistente: () => true, marca: "kiron", flyers: null } };

  beforeAll(async () => {
    t = await createTestDb();
    await t.pg.exec("set role kiron_api");
    setDbForTests(t.db);
  }, 60_000);
  afterAll(async () => {
    setDbForTests(undefined);
    await t.close();
  });
  beforeEach(async () => {
    archivos = new Map();
    await t.pg.exec("delete from public.banners; delete from public.banner_imagenes;");
  });

  it("la imagen va a Storage y a la biblioteca; el banner guarda la referencia y el encuadre", async () => {
    const img = await subirImagen(subida(), o);
    expect(img.url).toMatch(/^https:\/\/storage\.ficticio\.test\/banners\/kiron\/banner-[a-f0-9]{12}\.webp$/);
    expect([...archivos.values()]).toEqual(["image/webp"]);
    const b = await crearBanner({ titulo: "A", imagen: img.ref, imagenMovil: img.ref, publicado: true, encuadre: { ...ENC, fondo: "#f4f8ec" }, encuadreMovil: ENC_M }, o);
    expect(b).toMatchObject({ imagen: img.url, imagenMovil: img.url, encuadre: { ajuste: "completa", x: 30, y: 70, zoom: 140, fondo: "#f4f8ec" }, encuadreMovil: ENC_M });
    expect((await editarBanner(b.id, { titulo: "A2" }, o)).encuadreMovil).toEqual(ENC_M);
    const r = await t.pg.query<{ imagen: string }>("select imagen from public.banners");
    expect(r.rows[0]!.imagen).toBe(img.ref);
    expect((await biblioteca(o)).find((i) => i.ref === img.ref)!.enUso).toBe(1);
  });

  it("publica solo los publicados, respeta el orden y rechaza imágenes que no existen", async () => {
    const img = await subirImagen(subida(), o);
    const a = await crearBanner({ titulo: "A", imagen: img.ref, publicado: true }, o);
    const b = await crearBanner({ titulo: "B", imagen: img.ref }, o);
    const c = await crearBanner({ titulo: "C", imagen: img.ref, publicado: true }, o);
    expect((await bannersPublicos(o)).map((x) => x.titulo)).toEqual(["A", "C"]);
    await ordenarBanners([c.id, b.id, a.id], o);
    expect((await bannersAdmin(o)).map((x) => x.titulo)).toEqual(["C", "B", "A"]);
    const err = (await crearBanner({ titulo: "X", imagen: "webinar:no-existe" }, o).catch((x: unknown) => x)) as HttpError;
    expect(err.status).toBe(400);
    const e = await editarBanner(a.id, { titulo: "A2" }, o);
    expect(e).toMatchObject({ titulo: "A2", imagenRef: img.ref, publicado: true });
    /* Caducidad (K-25): se guarda y el vencido deja de publicarse. */
    expect(a.vence).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await editarBanner(a.id, { vence: "2020-01-01" }, o)).vencido).toBe(true);
    expect((await bannersPublicos(o)).map((x) => x.titulo)).toEqual(["C"]);
    expect((await editarBanner(a.id, { vence: null }, o)).vence).toBeNull();
  });

  it("borrar el banner deja la imagen; borrar la imagen libre la quita de Storage", async () => {
    const img = await subirImagen(subida(), o);
    const b = await crearBanner({ titulo: "A", imagen: img.ref }, o);
    expect(((await borrarImagen(img.id!, o).catch((x: unknown) => x)) as HttpError).status).toBe(409);
    await borrarBanner(b.id, o);
    expect(archivos.size).toBe(1);
    await borrarImagen(img.id!, o);
    expect(archivos.size).toBe(0);
    expect((await biblioteca(o)).filter((i) => i.origen === "subida")).toEqual([]);
  });

  it(`no pasa de ${BANNERS_MAX} banners`, async () => {
    const img = await subirImagen(subida(), o);
    for (let i = 0; i < BANNERS_MAX; i++) await crearBanner({ titulo: "A", imagen: img.ref }, o);
    const err = (await crearBanner({ titulo: "A", imagen: img.ref }, o).catch((x: unknown) => x)) as HttpError;
    expect(err.status).toBe(409);
  });
});
