/* Panel de usuarios del administrador: servicio con Supabase (PGlite, como kiron_api) y rutas en demo.
   Solo datos ficticios (.test). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { detalleUsuario, editarUsuario, fechaMx, listarUsuarios, restablecerUsuario, type OpcionesUsuarios } from "../src/modules/usuarios/service";
import { createTestDb, type TestDb } from "./db/pglite";
import { admin, get, useDemo } from "./helpers";

let t: TestDb;
let ana: string;
let beto: string;
const enviados: string[] = [];
const o: OpcionesUsuarios = {
  persistente: () => true,
  marca: "kiron",
  recuperar: async (email) => {
    enviados.push(email);
  },
};

beforeAll(async () => {
  t = await createTestDb();
  const q = (s: string, p: unknown[] = []) => t.pg.query<{ id: string }>(s, p);
  ana = (await q("insert into auth.users (email, last_sign_in_at) values ('ana@ficticio.test', '2026-12-01T05:00:00Z') returning id")).rows[0]!.id;
  beto = (await q("insert into auth.users (email) values ('beto@ficticio.test') returning id")).rows[0]!.id;
  await q("insert into public.perfiles (cuenta_id, marca, nombre, nivel, perfil_completo) values ($1, 'kiron', 'Ana Ficticia', 'medico_veterinario', true)", [ana]);
  await q("insert into public.perfiles (cuenta_id, marca) values ($1, 'kiron')", [beto]);
  await q("insert into legado.usuarios (marca, wp_id, email, cuenta_id, registrado_en) values ('kiron', 9, 'beto@ficticio.test', $1, '2019-03-15T12:00:00Z')", [beto]);
  await q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 9, 'beto@ficticio.test', 'phpass', $1)", ["$P$B" + "y".repeat(30)]);
  await t.pg.exec("set role kiron_api");
  setDbForTests(t.db);
}, 60_000);

afterAll(async () => {
  setDbForTests(undefined);
  await t?.close();
});

describe("Usuarios con Supabase", () => {
  it("lista con resumen, fechas DD/MM/AAAA en hora del centro de México y filtros", async () => {
    const p = await listarUsuarios({}, o);
    expect(p).toMatchObject({ total: 2, pagina: 1, demo: false, resumen: { total: 2, activos: 1, wpPendiente: 1, perfilIncompleto: 1, admins: 0, wordpress: 1 } });
    const b = p.filas.find((f) => f.cuentaId === beto)!;
    expect(b).toMatchObject({ correo: "beto@ficticio.test", origen: "wordpress", registro: "15/03/2019", ultimoAcceso: null, wpPendiente: true, nivel: "sin_dato" });
    /* 05:00 UTC del 01/12 es todavía 30/11 en el centro de México. */
    expect(p.filas.find((f) => f.cuentaId === ana)!.ultimoAcceso).toBe("30/11/2026");
    expect((await listarUsuarios({ buscar: "ANA" }, o)).filas.map((f) => f.correo)).toEqual(["ana@ficticio.test"]);
    expect((await listarUsuarios({ estado: "wp_pendiente" }, o)).total).toBe(1);
    expect((await listarUsuarios({ pagina: 2 }, o)).filas).toEqual([]);
  });

  it("detalle, edición (completa el perfil) y correo de restablecimiento", async () => {
    expect(await detalleUsuario(beto, o)).toMatchObject({ certificados: 0, webinars: 0, perfilCompleto: false });
    const d = await editarUsuario(beto, { nombre: "Beto Ficticio", cedula: "7654321", nivel: "estudiante" }, o);
    expect(d).toMatchObject({ nombre: "Beto Ficticio", cedula: "7654321", nivel: "estudiante", perfilCompleto: true, rol: "mvz" });
    await restablecerUsuario(beto, o);
    expect(enviados).toEqual(["beto@ficticio.test"]);
  });

  it("una cuenta que no existe es 404", async () => {
    const otra = "00000000-0000-4000-8000-000000000000";
    await expect(detalleUsuario(otra, o)).rejects.toBeInstanceOf(HttpError);
    await expect(editarUsuario(otra, { nombre: "X", cedula: null, nivel: "otro" }, o)).rejects.toMatchObject({ status: 404 });
  });
});

describe("fechaMx", () => {
  it("formatea en DD/MM/AAAA y tolera vacíos", () => {
    expect(fechaMx("2026-12-10T18:00:00Z")).toBe("10/12/2026");
    expect(fechaMx(null)).toBeNull();
    expect(fechaMx("no-es-fecha")).toBeNull();
  });
});

describe("Rutas en demo", () => {
  useDemo();
  it("el admin lista los alumnos de ejemplo y edita uno; el médico no tiene acceso", async () => {
    const r = await admin.get<{ demo: boolean; total: number; filas: { cuentaId: string }[] }>("/usuarios?estado=todos");
    expect(r.status).toBe(200);
    expect(r.body.demo).toBe(true);
    expect(r.body.total).toBeGreaterThan(0);
    const id = r.body.filas[0]!.cuentaId;
    expect((await admin.get(`/usuarios/${id}`)).status).toBe(200);
    const e = await admin.patch<{ nombre: string }>(`/usuarios/${id}`, { nombre: "MVZ Nombre Corregido", cedula: "", nivel: "otro" });
    expect(e.status).toBe(200);
    expect(e.body.nombre).toBe("MVZ Nombre Corregido");
    expect((await admin.post(`/usuarios/${id}/restablecer`)).status).toBe(202);
    expect((await get("/api/admin/usuarios", "mvz")).status).toBe(403);
  });

  it("valida filtros, ids y datos", async () => {
    expect((await admin.get("/usuarios?estado=borrados")).status).toBe(400);
    expect((await admin.get("/usuarios/no-es-id")).status).toBe(400);
    expect((await admin.get("/usuarios/demo-99999")).status).toBe(404);
    expect((await admin.patch("/usuarios/demo-1", { nombre: "", cedula: null, nivel: "otro" })).status).toBe(400);
    expect((await admin.patch("/usuarios/demo-1", { nombre: "X", cedula: null, nivel: "admin" })).status).toBe(400);
  });
});
