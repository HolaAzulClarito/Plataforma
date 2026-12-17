/* Administración de productos (ADR-009): /api/admin/productos con el store en memoria y con Postgres (PGlite),
   y el catálogo público, que solo ve los productos publicados con fecha cumplida. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setDbForTests } from "../src/lib/db";
import { createTestDb, type TestDb } from "./db/pglite";
import { admin, call, get, T0, useDemo } from "./helpers";

useDemo();

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const nuevo = (extra: Record<string, unknown> = {}) => ({
  name: "Kironvet Prueba 50 mg",
  slug: "kironvet-prueba-50-mg",
  cat: "Cardiológicos",
  categories: ["Biológicos"],
  img: PNG,
  images: ["https://kironmexico.com/wp-content/uploads/prueba.webp"],
  shortDesc: "Tabletas para caninos.",
  desc: "## Indicaciones\nInsuficiencia cardiaca.",
  inventoryStatus: "in_stock",
  stock: 25,
  sku: "KI-PR-050",
  status: "draft",
  publishedAt: "",
  isNew: true,
  featured: false,
  related: ["spirocard-duo-10", "no-existe"],
  ...extra,
});

const publicSlugs = async () => ((await get("/api/productos")).body as { slug: string }[]).map((p) => p.slug);

/* Flujo completo; se ejecuta igual contra memoria y contra Postgres y deja el catálogo como estaba. */
async function flujo() {
  const alta = await admin.post("/productos", nuevo());
  expect(alta.status).toBe(201);
  expect(alta.body).toMatchObject({ slug: "kironvet-prueba-50-mg", status: "draft", inventoryStatus: "in_stock", stock: 25, categories: ["Biológicos"], related: ["spirocard-duo-10"] });
  expect(alta.body.publishedAt).toBeUndefined();

  /* Borrador: lo ve el admin, no el sitio. */
  expect(await publicSlugs()).not.toContain("kironvet-prueba-50-mg");
  expect((await get("/api/productos/kironvet-prueba-50-mg")).status).toBe(404);
  const lista = await admin.get("/productos?status=draft&q=ki-pr");
  expect(lista.body.items.map((p: { slug: string }) => p.slug)).toEqual(["kironvet-prueba-50-mg"]);
  expect(lista.body.counts.draft).toBe(1);

  /* Publicar sin fecha = publicar ahora. */
  const pub = await admin.patch("/productos/kironvet-prueba-50-mg", { status: "published" });
  expect(pub.status).toBe(200);
  expect(pub.body.publishedAt).toBe(new Date(T0).toISOString());
  expect(await publicSlugs()).toContain("kironvet-prueba-50-mg");
  const ficha = await get("/api/productos/kironvet-prueba-50-mg");
  expect(ficha.body.product).toMatchObject({ shortDesc: "Tabletas para caninos.", images: ["https://kironmexico.com/wp-content/uploads/prueba.webp"] });

  /* Un producto relacionado con este sigue la pista al cambiar el slug. */
  await admin.patch("/productos/spirocard-duo-2-5", { related: ["kironvet-prueba-50-mg"] });
  const ren = await admin.patch("/productos/kironvet-prueba-50-mg", { slug: "kironvet-prueba-60-mg", name: "Kironvet Prueba 60 mg", stock: null });
  expect(ren.body.slug).toBe("kironvet-prueba-60-mg");
  expect(ren.body.stock).toBeUndefined();
  expect((await admin.get("/productos/kironvet-prueba-50-mg")).status).toBe(404);
  expect((await admin.get("/productos/spirocard-duo-2-5")).body.related).toEqual(["kironvet-prueba-60-mg"]);

  /* Fecha futura: programado, oculto en el sitio. */
  await admin.patch("/productos/kironvet-prueba-60-mg", { publishedAt: new Date(T0 + 864e5).toISOString() });
  expect(await publicSlugs()).not.toContain("kironvet-prueba-60-mg");

  /* Duplicar: borrador con slug libre y sin SKU. */
  const dup = await admin.post("/productos/kironvet-prueba-60-mg/duplicar");
  expect(dup.status).toBe(201);
  expect(dup.body).toMatchObject({ name: "Kironvet Prueba 60 mg (copia)", slug: "kironvet-prueba-60-mg-copia", status: "draft" });
  expect(dup.body.sku).toBeUndefined();

  /* Borrar: desaparece y sale de los relacionados. */
  expect((await admin.del("/productos/kironvet-prueba-60-mg")).status).toBe(204);
  expect((await admin.del("/productos/kironvet-prueba-60-mg-copia")).status).toBe(204);
  expect((await admin.get("/productos/kironvet-prueba-60-mg")).status).toBe(404);
  const sp = (await admin.get("/productos/spirocard-duo-2-5")).body;
  expect(sp.related).toBeUndefined();
  /* Editar un producto existente ya publicado no le inventa fecha de publicación. */
  expect(sp.publishedAt).toBeUndefined();
}

/* Categorías (ADR-017): mismo recorrido en memoria y en Postgres. */
async function flujoCategorias() {
  type C = { nombre: string; productos: number }[];
  const de = (l: C, n: string) => l.find((c) => c.nombre === n)?.productos;
  const producto = async () => (await admin.get("/productos/kironvet-prueba-50-mg")).body as { cat: string; categories: string[] };
  const antes = ((await admin.get("/categorias")).body as C).length;
  expect((await admin.post("/categorias", { nombre: "  Prueba   Uno " })).status).toBe(201);
  const dos = await admin.post<C>("/categorias", { nombre: "Prueba Dos" });
  expect(dos.body.slice(-2)).toEqual([{ nombre: "Prueba Uno", productos: 0 }, { nombre: "Prueba Dos", productos: 0 }]);
  for (const nombre of ["prueba uno", "cardiologicos", "Todos"]) expect((await admin.post("/categorias", { nombre })).status, nombre).toBe(409);
  expect((await admin.post("/categorias", { nombre: " " })).status).toBe(400);

  await admin.post("/productos", nuevo({ cat: "Prueba Uno", categories: ["Prueba Dos", "Biológicos"] }));
  expect(de((await admin.get("/categorias")).body as C, "Prueba Dos")).toBe(1);
  /* Borrar la principal: la primera adicional toma su lugar. Borrar una adicional: solo sale de la lista. */
  expect((await admin.del("/categorias/" + encodeURIComponent("Prueba Uno"))).status).toBe(200);
  expect(await producto()).toMatchObject({ cat: "Prueba Dos", categories: ["Biológicos"] });
  await admin.patch("/productos/kironvet-prueba-50-mg", { cat: "Biológicos", categories: ["Prueba Dos"] });
  await admin.del("/categorias/" + encodeURIComponent("Prueba Dos"));
  expect(await producto()).toMatchObject({ cat: "Biológicos", categories: [] });
  expect((await admin.del("/categorias/" + encodeURIComponent("Prueba Dos"))).status).toBe(404);

  /* Quitar la categoría al producto; con solo adicionales, la primera pasa a principal. */
  await admin.patch("/productos/kironvet-prueba-50-mg", { cat: "", categories: [], status: "published" });
  expect((await producto()).cat).toBe("");
  expect((await get("/api/productos/kironvet-prueba-50-mg")).body.related).toEqual([expect.objectContaining({ slug: "spirocard-duo-10" })]);
  await admin.patch("/productos/kironvet-prueba-50-mg", { cat: "", categories: ["Biológicos"] });
  expect(await producto()).toMatchObject({ cat: "Biológicos", categories: [] });

  /* Única categoría borrada: el producto se queda sin ninguna. */
  await admin.post("/categorias", { nombre: "Prueba Tres" });
  await admin.patch("/productos/kironvet-prueba-50-mg", { cat: "Prueba Tres", categories: [] });
  await admin.del("/categorias/" + encodeURIComponent("Prueba Tres"));
  expect(await producto()).toMatchObject({ cat: "", categories: [] });
  await admin.del("/productos/kironvet-prueba-50-mg");
  expect(((await admin.get("/categorias")).body as C).length).toBe(antes);
}

describe("Administración de productos (memoria)", () => {
  it("crea y borra categorías y las quita de los productos", flujoCategorias);

  it("solo el rol admin entra", async () => {
    expect((await call("GET", "/api/admin/productos")).status).toBe(401);
    expect((await call("GET", "/api/admin/productos", { role: "mvz" })).status).toBe(403);
    expect((await call("DELETE", "/api/admin/productos/vibix-rabia", { role: "mvz" })).status).toBe(403);
  });

  it("lista todo el catálogo con conteos y filtros", async () => {
    const r = await admin.get("/productos");
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(112);
    expect(r.body.counts).toEqual({ all: 112, published: 112, draft: 0 });
    expect(r.body.items[0]).toMatchObject({ status: "published", inventoryStatus: "in_stock", images: [], categories: [] });
    const cardio = await admin.get("/productos?cat=Cardiol%C3%B3gicos&q=spirocard");
    expect(cardio.body.items.length).toBeGreaterThan(0);
    expect(cardio.body.items.every((p: { cat: string; name: string }) => p.cat === "Cardiológicos" && /spirocard/i.test(p.name))).toBe(true);
    expect((await admin.get("/productos?inventory=out_of_stock")).body.total).toBe(0);
    expect((await admin.get("/productos?status=otro")).status).toBe(400);
  });

  it("crea, publica, renombra, programa, duplica y borra", flujo);

  it("valida slug y SKU repetidos, categoría inexistente e imágenes", async () => {
    expect((await admin.post("/productos", nuevo({ slug: "vibix-rabia" }))).status).toBe(409);
    await admin.post("/productos", nuevo());
    expect((await admin.post("/productos", nuevo({ slug: "otro-slug", sku: "ki-pr-050" }))).status).toBe(409);
    expect((await admin.post("/productos", nuevo({ slug: "otro-slug", sku: "", cat: "No existe" }))).status).toBe(400);
    expect((await admin.post("/productos", nuevo({ slug: "otro-slug", sku: "", img: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" }))).status).toBe(400);
    expect((await admin.post("/productos", nuevo({ slug: "otro-slug", sku: "", img: "http://inseguro.mx/a.png" }))).status).toBe(400);
    expect((await admin.post("/productos", nuevo({ slug: "Mal Slug" }))).status).toBe(400);
    expect((await admin.post("/productos", nuevo({ slug: "otro-slug", extra: 1 }))).status).toBe(400);
    const grande = "data:image/png;base64," + "A".repeat(Math.ceil((1.1 * 1024 * 1024 * 4) / 3));
    expect((await admin.post("/productos", nuevo({ slug: "otro-slug", sku: "", img: grande }))).status).toBe(400);
  });

  it("editar, duplicar o borrar un producto inexistente responde 404", async () => {
    expect((await admin.patch("/productos/no-existe", { status: "draft" })).status).toBe(404);
    expect((await admin.post("/productos/no-existe/duplicar")).status).toBe(404);
    expect((await admin.del("/productos/no-existe")).status).toBe(404);
  });

  it("pasar un producto existente a borrador lo saca del sitio y de los relacionados", async () => {
    await admin.patch("/productos/spirocard-duo-5", { status: "draft" });
    expect(await publicSlugs()).not.toContain("spirocard-duo-5");
    const r = await get("/api/productos/spirocard-duo-10");
    expect(r.body.related.map((p: { slug: string }) => p.slug)).not.toContain("spirocard-duo-5");
  });
});

describe("Administración de productos (Postgres)", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb({ seed: true });
  }, 60_000);
  afterAll(async () => t?.close());
  afterEach(() => setDbForTests(undefined));

  it("el mismo flujo funciona contra la base y deja el catálogo igual que en memoria", async () => {
    setDbForTests(t.db);
    await flujo();
    const enBase = (await get("/api/productos")).body;
    setDbForTests(undefined);
    expect(enBase).toEqual((await get("/api/productos")).body);
  });

  it("crea y borra categorías como kiron_api, igual que en memoria", async () => {
    setDbForTests(t.db);
    await t.pg.exec("set role kiron_api");
    try {
      await flujoCategorias();
    } finally {
      await t.pg.exec("reset role");
    }
  });

  it("los productos nuevos van al final del catálogo", async () => {
    setDbForTests(t.db);
    await admin.post("/productos", nuevo({ status: "published" }));
    try {
      const slugs = await publicSlugs();
      expect(slugs.at(-1)).toBe("kironvet-prueba-50-mg");
    } finally {
      await admin.del("/productos/kironvet-prueba-50-mg");
    }
  });
});
