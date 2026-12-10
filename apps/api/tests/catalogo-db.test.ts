/* Catálogo con Postgres (fase 1 de ADR-007): misma salida que el store en memoria, la base manda cuando está
   configurada, y una falla de la base responde 503 sin caer a los JSON ni filtrar detalles. */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setDbForTests, type Db } from "../src/lib/db";
import { memoryRepo, pgRepo } from "../src/modules/catalogo/repository";
import { createTestDb, type TestDb } from "./db/pglite";
import { admin, call, get, useDemo } from "./helpers";

useDemo();

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb({ seed: true });
}, 60_000);
afterAll(async () => t?.close());
afterEach(() => setDbForTests(undefined));

const RUTAS = ["/api/categorias", "/api/productos", "/api/productos/spirocard-duo-10", "/api/productos/vibix-rabia", "/api/representantes", "/api/paises", "/api/videos"];

describe("Repositorio de Postgres contra el store en memoria", () => {
  it("categorías, productos, representantes, países y videos son idénticos", async () => {
    const pg = pgRepo(t.db);
    expect(await pg.categories()).toEqual(await memoryRepo.categories());
    expect(await pg.products()).toEqual(await memoryRepo.products());
    expect(await pg.reps()).toEqual(await memoryRepo.reps());
    expect(await pg.countries()).toEqual(await memoryRepo.countries());
    expect(await pg.videos()).toEqual(await memoryRepo.videos());
  });

  it("conectado como kiron_api (rol de producción) lee lo mismo, escribe solo productos y representantes", async () => {
    await t.pg.exec("set role kiron_api");
    try {
      const pg = pgRepo(t.db);
      expect(await pg.products()).toEqual(await memoryRepo.products());
      expect(await pg.reps()).toEqual(await memoryRepo.reps());
      await t.pg.query("begin");
      try {
        await t.pg.query("update public.productos set nombre = 'x' where slug = 'vibix-rabia'");
      } finally {
        await t.pg.query("rollback");
      }
      await expect(t.pg.query("update public.categorias set nombre = 'x'")).rejects.toThrow(/permission denied/);
      await expect(t.pg.query("truncate public.productos")).rejects.toThrow(/permission denied/);
      /* Desde la Etapa 2 lee perfiles (db-auth.test.ts), pero sigue sin borrarlos ni leer tablas de legado. */
      await expect(t.pg.query("delete from public.perfiles")).rejects.toThrow(/permission denied/);
      await expect(t.pg.query("select * from legado.password_legado")).rejects.toThrow(/permission denied/);
    } finally {
      await t.pg.exec("reset role");
    }
  });

  it("las rutas públicas responden igual con y sin base de datos", async () => {
    const memoria = await Promise.all(RUTAS.map((r) => get(r)));
    setDbForTests(t.db);
    const base = await Promise.all(RUTAS.map((r) => get(r)));
    base.forEach((b, i) => {
      expect(b.status, RUTAS[i]).toBe(200);
      expect(b.body, RUTAS[i]).toEqual(memoria[i]!.body);
    });
  });
});

describe("Selección de fuente", () => {
  it("con base configurada, la API lee de la base (no de los JSON)", async () => {
    await t.pg.query(
      "insert into public.productos (slug, nombre, categoria, imagen, orden) values ('producto-ficticio-prueba', 'Producto ficticio', (select nombre from public.categorias limit 1), 'x.png', 9999)",
    );
    try {
      setDbForTests(t.db);
      const r = await get("/api/productos/producto-ficticio-prueba");
      expect(r.status).toBe(200);
      expect(r.body.product.name).toBe("Producto ficticio");
      setDbForTests(undefined);
      expect((await get("/api/productos/producto-ficticio-prueba")).status).toBe(404);
    } finally {
      await t.pg.query("delete from public.productos where slug = 'producto-ficticio-prueba'");
    }
  });

  it("sin base configurada usa el store en memoria", async () => {
    setDbForTests(null);
    const r = await get("/api/productos");
    expect(r.status).toBe(200);
    expect(r.body).toHaveLength(112);
  });

  it("distribuidores (datos de ejemplo) siguen en memoria aunque haya base", async () => {
    setDbForTests(t.db);
    const r = await get("/api/distribuidores");
    expect(r.status).toBe(200);
    expect(r.body.length).toBeGreaterThan(0);
  });

  it("validación intacta: slug inválido 400 y producto inexistente 404 con base", async () => {
    setDbForTests(t.db);
    expect((await get("/api/productos/Mal%20Slug")).status).toBe(400);
    expect((await get("/api/productos/no-existe")).status).toBe(404);
  });
});

describe("Falla de la base de datos", () => {
  /* Base que falla como lo haría el driver: mensaje con detalles internos y un código de Postgres. */
  const SECRETO = "password authentication failed for user postgres.abc at db.ficticio.supabase.co";
  const rota = new Proxy({} as Db, {
    get: () => () => {
      throw Object.assign(new Error(SECRETO), { code: "28P01" });
    },
  });

  it("responde 503 genérico, sin caer a los JSON y sin filtrar el mensaje del driver", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    setDbForTests(rota);
    for (const ruta of RUTAS) {
      const r = await get(ruta);
      expect(r.status, ruta).toBe(503);
      expect(r.body).toEqual({ error: "Servicio no disponible. Intenta de nuevo en unos minutos." });
      expect(r.text).not.toContain("supabase");
    }
    const registrado = log.mock.calls.flat().join(" ");
    expect(registrado).toContain("28P01");
    expect(registrado).not.toContain("password");
    expect(registrado).not.toContain("supabase.co");
    log.mockRestore();
  });

  it("una base cerrada también responde 503", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const cerrada = await createTestDb();
    await cerrada.close();
    setDbForTests(cerrada.db);
    expect((await get("/api/categorias")).status).toBe(503);
    log.mockRestore();
  }, 60_000);
});

describe("Representantes administrables", () => {
  const NUEVOS = {
    zonas: [
      { zone: "Norte", states: "Nuevo León y Coahuila", people: [["Persona Ficticia Uno", "Promotor", "pficticia1", "81 0000 0001"]] },
      { zone: "Sur", states: "Oaxaca", people: [] },
    ],
    nacionales: [["Persona Ficticia Dos", "Gerente nacional", "pficticia2", "55 0000 0002"]],
  } as const;

  it("kiron_api reemplaza zonas y personas en orden; el resultado es el mismo que en memoria", async () => {
    const antes = await memoryRepo.reps();
    await t.pg.exec("set role kiron_api");
    try {
      const pg = pgRepo(t.db);
      await pg.saveReps(structuredClone(NUEVOS) as never);
      expect(await pg.reps()).toEqual(NUEVOS);
      await pg.saveReps(antes);
      expect(await pg.reps()).toEqual(antes);
    } finally {
      await t.pg.exec("reset role");
    }
  });

  it("PUT /api/admin/representantes guarda, lo ve la página pública y valida los datos", async () => {
    const r = await admin.put("/representantes", NUEVOS);
    expect(r.status).toBe(200);
    expect(r.body).toEqual(NUEVOS);
    expect((await get("/api/representantes")).body).toEqual(NUEVOS);
    const mal = (cambio: object) => admin.put("/representantes", { ...NUEVOS, ...cambio });
    expect((await mal({ nacionales: [["", "", "x", "55 0000 0002"]] })).status).toBe(400);
    expect((await mal({ nacionales: [["Nombre", "", "con espacio", "55 0000 0002"]] })).status).toBe(400);
    expect((await mal({ nacionales: [["Nombre", "", "usuario", "55 0000 00"]] })).status).toBe(400);
    expect((await mal({ zonas: [NUEVOS.zonas[0], { ...NUEVOS.zonas[1], zone: "norte" }] })).status).toBe(400);
    expect((await call("PUT", "/api/admin/representantes", { role: "mvz", body: NUEVOS })).status).toBe(403);
  });
});

