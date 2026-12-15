/* Banners del inicio (20261230000000_banners.sql): en demo (memoria) y con sesión real (PGlite como kiron_api + Storage
   en memoria). Imágenes ficticias de pocos bytes con la firma correcta. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BANNERS_MAX } from "@kiron/shared";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import type { AlmacenBanners } from "../src/modules/banners/almacen";
import { bannersAdmin, bannersPublicos, borrarBanner, crearBanner, editarBanner, LIMITE_BANNERS, ordenarBanners, type OpcionesBanners } from "../src/modules/banners/service";
import { createTestDb, type TestDb } from "./db/pglite";
import { admin, call, useDemo } from "./helpers";

const WEBP = "data:image/webp;base64," + Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "latin1").toString("base64");
const PNG = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]).toString("base64");
const DISFRAZADO = "data:image/webp;base64," + Buffer.from("GIF89a-no-es-webp").toString("base64");
const alta = (extra: Record<string, unknown> = {}) => ({ titulo: "Nuevo producto", enlace: "/productos", publicado: true, imagen: WEBP, ancho: 1920, alto: 640, ...extra });

describe("banners en demo", () => {
  useDemo();

  it("el público ve solo los publicados, en su orden", async () => {
    expect((await call("GET", "/api/banners")).body).toEqual([]);
    const a = await admin.post("/banners", alta({ titulo: "Uno" }));
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ titulo: "Uno", enlace: "/productos", publicado: true, orden: 0, imagenMovil: null });
    await admin.post("/banners", alta({ titulo: "Dos", publicado: false }));
    const b = await admin.post("/banners", alta({ titulo: "Tres", enlace: "", imagenMovil: PNG }));
    expect(b.body.enlace).toBeNull();
    expect(b.body.imagenMovil).toBe(PNG);
    const pub = await call("GET", "/api/banners");
    expect(pub.body.map((x: { titulo: string }) => x.titulo)).toEqual(["Uno", "Tres"]);
    expect((await admin.get("/banners")).body).toHaveLength(3);
  });

  it("rechaza archivos que no son imagen, enlaces inválidos y más de 8", async () => {
    expect((await admin.post("/banners", alta({ imagen: DISFRAZADO }))).status).toBe(400);
    expect((await admin.post("/banners", alta({ enlace: "javascript:alert(1)" }))).status).toBe(400);
    expect((await admin.post("/banners", alta({ enlace: "//otro.sitio" }))).status).toBe(400);
    expect((await admin.post("/banners", alta({ enlace: "http://inseguro.test" }))).status).toBe(400);
    expect((await admin.post("/banners", alta({ enlace: "https://kironmexico.com/promo" }))).status).toBe(201);
    for (let i = 1; i < BANNERS_MAX; i++) expect((await admin.post("/banners", alta())).status).toBe(201);
    const extra = await admin.post("/banners", alta());
    expect(extra.status).toBe(409);
    expect(extra.body.error).toBe(LIMITE_BANNERS);
  });

  it("edita, reordena y borra", async () => {
    const a = (await admin.post("/banners", alta({ titulo: "A" }))).body;
    const b = (await admin.post("/banners", alta({ titulo: "B" }))).body;
    const e = await admin.patch(`/banners/${a.id}`, { publicado: false, imagenMovil: PNG, titulo: "A2" });
    expect(e.body).toMatchObject({ titulo: "A2", publicado: false, imagenMovil: PNG });
    expect((await admin.patch(`/banners/${a.id}`, { imagen: PNG })).status).toBe(400);
    expect((await admin.patch(`/banners/${a.id}`, { imagen: PNG, ancho: 1200, alto: 400 })).body).toMatchObject({ imagen: PNG, ancho: 1200 });
    expect((await admin.patch(`/banners/${a.id}`, { imagenMovil: null })).body.imagenMovil).toBeNull();
    const o = await admin.put("/banners/orden", { ids: [b.id, a.id] });
    expect(o.body.map((x: { titulo: string }) => x.titulo)).toEqual(["B", "A2"]);
    expect((await admin.put("/banners/orden", { ids: [b.id] })).status).toBe(400);
    expect((await admin.del(`/banners/${b.id}`)).status).toBe(204);
    expect((await admin.del(`/banners/${b.id}`)).status).toBe(404);
    expect((await admin.get("/banners")).body).toHaveLength(1);
  });

  it("solo el administrador los gestiona", async () => {
    expect((await call("POST", "/api/admin/banners", { role: "mvz", body: alta() })).status).toBe(403);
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
  const o: OpcionesBanners = { persistente: () => true, marca: "kiron", almacen };
  const datos = (extra: Record<string, unknown> = {}) => alta(extra) as Parameters<typeof crearBanner>[0];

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
    await t.pg.exec("delete from public.banners");
  });

  it("guarda la ruta en la base y la imagen en Storage", async () => {
    const b = await crearBanner(datos({ imagenMovil: PNG }), o);
    expect(b.imagen).toMatch(/^https:\/\/storage\.ficticio\.test\/banners\/kiron\/banner-[a-f0-9]{12}\.webp$/);
    expect(b.imagenMovil).toMatch(/\.png$/);
    expect([...archivos.values()].sort()).toEqual(["image/png", "image/webp"]);
    const r = await t.pg.query<{ imagen_ruta: string }>("select imagen_ruta from public.banners");
    expect(r.rows[0]!.imagen_ruta).toMatch(/^kiron\/banner-/);
  });

  it("publica solo los publicados y respeta el orden", async () => {
    const a = await crearBanner(datos({ titulo: "A" }), o);
    const b = await crearBanner(datos({ titulo: "B", publicado: false }), o);
    const c = await crearBanner(datos({ titulo: "C" }), o);
    expect((await bannersPublicos(o)).map((x) => x.titulo)).toEqual(["A", "C"]);
    await ordenarBanners([c.id, b.id, a.id], o);
    expect((await bannersAdmin(o)).map((x) => x.titulo)).toEqual(["C", "B", "A"]);
  });

  it("al reemplazar o borrar, quita las imágenes viejas de Storage", async () => {
    const b = await crearBanner(datos({ imagenMovil: PNG }), o);
    expect(archivos.size).toBe(2);
    const e = await editarBanner(b.id, { imagen: PNG, ancho: 1920, alto: 640, imagenMovil: null, titulo: "Otro" }, o);
    expect(e.titulo).toBe("Otro");
    expect(e.imagenMovil).toBeNull();
    expect([...archivos.keys()]).toEqual([e.imagen.replace("https://storage.ficticio.test/banners/", "")]);
    await borrarBanner(b.id, o);
    expect(archivos.size).toBe(0);
    const err = await borrarBanner(b.id, o).catch((x: unknown) => x);
    expect(err).toBeInstanceOf(HttpError);
  });

  it("no pasa de 8 banners", async () => {
    for (let i = 0; i < BANNERS_MAX; i++) await crearBanner(datos(), o);
    const err = (await crearBanner(datos(), o).catch((x: unknown) => x)) as HttpError;
    expect(err.status).toBe(409);
  });
});
