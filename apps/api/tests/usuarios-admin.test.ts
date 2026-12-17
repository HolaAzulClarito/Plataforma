/* Panel de usuarios del administrador: servicio con Supabase (PGlite, como kiron_api) y rutas en demo.
   Solo datos ficticios (.test). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { altaAdministrador, altaUsuario, CORREO_REGISTRADO, ALTA_SIN_PASSWORD, ALTA_SIN_SERVICIO, detalleUsuario, eliminarUsuario, NO_ELIMINARSE, NO_ERA_ADMIN, NO_QUITARSE, quitarAdministrador, ULTIMO_ADMIN, ULTIMO_ADMIN_ROL, editarUsuario, fechaMx, listarUsuarios, CORREO_EN_USO, type OpcionesUsuarios } from "../src/modules/usuarios/service";
import { createTestDb, type TestDb } from "./db/pglite";
import { admin, get, useDemo } from "./helpers";

let t: TestDb;
let ana: string;
let beto: string;
/* Supabase Auth simulado: la cuenta se crea como superusuario (kiron_api no escribe en auth.users). */
const passwords = new Map<string, string>();
const borradas: string[] = [];
const crearCuenta: OpcionesUsuarios["crearCuenta"] = async (email, password) => {
  passwords.set(email, password);
  await t.pg.exec("reset role");
  try {
    await t.pg.query("insert into auth.users (email) values ($1)", [email]);
  } finally {
    await t.pg.exec("set role kiron_api");
  }
  return { ok: true };
};
const o: OpcionesUsuarios = {
  persistente: () => true,
  marca: "kiron",
  /* Supabase Auth simulado: cambia el correo en auth.users y guarda la contraseña; un correo ocupado es yaExiste. */
  actualizarCuenta: async (id, c) => {
    await t.pg.exec("reset role");
    try {
      if (c.email) {
        const ocupado = (await t.pg.query("select 1 from auth.users where lower(email) = $1 and id <> $2", [c.email, id])).rows.length > 0;
        if (ocupado) return { ok: false, yaExiste: true };
        await t.pg.query("update auth.users set email = $1 where id = $2", [c.email, id]);
      }
    } finally {
      await t.pg.exec("set role kiron_api");
    }
    if (c.password) passwords.set(id, c.password);
    return { ok: true };
  },
  crearCuenta,
  borrarCuenta: async (id) => {
    await t.pg.exec("reset role");
    try {
      await t.pg.query("delete from auth.users where id = $1", [id]);
    } finally {
      await t.pg.exec("set role kiron_api");
    }
    borradas.push(id);
    return true;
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

  it("detalle y edición (completa el perfil) sin tocar la cuenta si no cambian correo ni contraseña", async () => {
    expect(await detalleUsuario(beto, o)).toMatchObject({ certificados: 0, webinars: 0, perfilCompleto: false });
    const d = await editarUsuario(beto, { nombre: "Beto Ficticio", cedula: "7654321", nivel: "estudiante", correo: "Beto@ficticio.test" }, o);
    expect(d).toMatchObject({ nombre: "Beto Ficticio", cedula: "7654321", nivel: "estudiante", perfilCompleto: true, rol: "mvz", wpPendiente: true });
    expect(passwords.has(beto)).toBe(false);
  });

  it("siglas: se editan, salen en la lista y se encuentran al buscar", async () => {
    expect(await editarUsuario(beto, { nombre: "Beto Ficticio", cedula: "7654321", siglas: "EMVZ" }, o)).toMatchObject({ siglas: "EMVZ", nivel: "estudiante", perfilCompleto: true });
    const p = await listarUsuarios({ buscar: "emvz" }, o);
    expect(p.filas.map((f) => [f.cuentaId, f.siglas])).toEqual([[beto, "EMVZ"]]);
  });

  it("el admin cambia correo y contraseña sin mandar correos; el legado de WordPress se sincroniza", async () => {
    const legado = async () => {
      await t.pg.exec("reset role");
      try {
        return (await t.pg.query<{ u: string; p: string; hash: string | null }>("select u.email as u, p.email as p, p.hash from legado.usuarios u join legado.password_legado p using (marca, wp_id) where u.wp_id = 9")).rows[0];
      } finally {
        await t.pg.exec("set role kiron_api");
      }
    };
    const datos = { nombre: "Beto Ficticio", cedula: "7654321", nivel: "estudiante" as const };
    await expect(editarUsuario(beto, { ...datos, correo: "ana@ficticio.test" }, o)).rejects.toMatchObject({ status: 409, message: CORREO_EN_USO });
    /* Solo el correo: sigue entrando con su contraseña de WordPress, ahora con el correo nuevo. */
    expect(await editarUsuario(beto, { ...datos, correo: "Beto.Nuevo@ficticio.test" }, o)).toMatchObject({ correo: "beto.nuevo@ficticio.test", wpPendiente: true });
    expect(await legado()).toMatchObject({ u: "beto.nuevo@ficticio.test", p: "beto.nuevo@ficticio.test" });
    expect((await legado())!.hash).not.toBeNull();
    /* Contraseña nueva: la de WordPress deja de valer. */
    expect(await editarUsuario(beto, { ...datos, password: "Clave-Nueva-123" }, o)).toMatchObject({ wpPendiente: false });
    expect(passwords.get(beto)).toBe("Clave-Nueva-123");
    expect((await legado())!.hash).toBeNull();
    await expect(editarUsuario(beto, { ...datos, password: "Clave-Nueva-123" }, { ...o, actualizarCuenta: undefined })).rejects.toMatchObject({ status: 503 });
  });

  it("una cuenta que no existe es 404", async () => {
    const otra = "00000000-0000-4000-8000-000000000000";
    await expect(detalleUsuario(otra, o)).rejects.toBeInstanceOf(HttpError);
    await expect(editarUsuario(otra, { nombre: "X", cedula: null, nivel: "otro" }, o)).rejects.toMatchObject({ status: 404 });
  });
});

describe("Alta de administradores con Supabase", () => {
  it("crea la cuenta nueva con la contraseña que da el admin; pide contraseña si no hay cuenta; promueve a un médico; repetir no duplica", async () => {
    await expect(altaAdministrador({ nombre: "Nueva Admin", correo: "Nueva.Admin@ficticio.test" }, o)).rejects.toMatchObject({ status: 400, message: ALTA_SIN_PASSWORD });
    expect(await altaAdministrador({ nombre: "Nueva Admin", correo: "Nueva.Admin@ficticio.test", password: "Clave-Ficticia-1" }, o)).toEqual({ resultado: "creado" });
    expect(passwords.get("nueva.admin@ficticio.test")).toBe("Clave-Ficticia-1");
    expect(await altaAdministrador({ nombre: "Ana", correo: "ana@ficticio.test" }, o)).toEqual({ resultado: "promovido" });
    expect(await altaAdministrador({ nombre: "Ana", correo: "ana@ficticio.test", password: "Otra-Clave-123" }, o)).toEqual({ resultado: "ya_era_admin" });
    expect(passwords.has("ana@ficticio.test")).toBe(false);
    const admins = await listarUsuarios({ estado: "admin" }, o);
    expect(admins.filas.map((f) => f.correo).sort()).toEqual(["ana@ficticio.test", "nueva.admin@ficticio.test"]);
    expect((await listarUsuarios({ estado: "medicos" }, o)).filas.map((f) => f.correo)).toEqual(["beto.nuevo@ficticio.test"]);
  });

  it("si Supabase Auth no responde, 503 sin crear nada", async () => {
    const sinAuth: OpcionesUsuarios = { ...o, crearCuenta: async () => ({ ok: false, yaExiste: false }) };
    await expect(altaAdministrador({ nombre: "X", correo: "otra@ficticio.test", password: "Clave-Ficticia-1" }, sinAuth)).rejects.toMatchObject({ status: 503, message: ALTA_SIN_SERVICIO });
  });
});

describe("Quitar el rol de administrador con Supabase", () => {
  it("regresa al admin a la lista de usuarios con su contraseña; no se lo quita uno mismo ni al último; se puede volver a promover", async () => {
    const nueva = (await listarUsuarios({ estado: "admin" }, o)).filas.find((a) => a.correo === "nueva.admin@ficticio.test")!.cuentaId;
    await expect(quitarAdministrador(nueva, nueva, o)).rejects.toMatchObject({ status: 409, message: NO_QUITARSE });
    await expect(quitarAdministrador(beto, ana, o)).rejects.toMatchObject({ status: 409, message: NO_ERA_ADMIN });
    const d = await quitarAdministrador(nueva, ana, o);
    expect(d.rol).toBe("mvz");
    expect((await listarUsuarios({ estado: "medicos" }, o)).filas.map((f) => f.cuentaId)).toContain(nueva);
    await expect(quitarAdministrador(ana, null, o)).rejects.toMatchObject({ status: 409, message: ULTIMO_ADMIN_ROL });
    /* Ya tiene cuenta: vuelve a ser admin sin contraseña ni nombre. */
    expect(await altaAdministrador({ correo: "nueva.admin@ficticio.test" }, o)).toEqual({ resultado: "promovido" });
    expect([...passwords.keys()].filter((k) => k.includes("@"))).toEqual(["nueva.admin@ficticio.test"]);
  });
});

describe("Eliminar usuarios con Supabase", () => {
  it("nadie se elimina a sí mismo; borra perfil y cuenta; con perfil en otra marca conserva la cuenta", async () => {
    await expect(eliminarUsuario(beto, beto, o)).rejects.toMatchObject({ status: 409, message: NO_ELIMINARSE });
    await t.pg.exec("reset role");
    await t.pg.query("insert into public.perfiles (cuenta_id, marca) values ($1, 'petspharma')", [beto]);
    await t.pg.exec("set role kiron_api");
    expect(await eliminarUsuario(beto, ana, o)).toEqual({ cuentaBorrada: false });
    expect(borradas).toEqual([]);
    await expect(detalleUsuario(beto, o)).rejects.toMatchObject({ status: 404 });
    await expect(eliminarUsuario(beto, ana, o)).rejects.toMatchObject({ status: 404 });
  });

  it("no deja eliminar al último administrador; con dos, sí (y borra la cuenta)", async () => {
    const admins = (await listarUsuarios({ estado: "admin" }, o)).filas;
    expect(admins.length).toBe(2);
    const nueva = admins.find((a) => a.correo === "nueva.admin@ficticio.test")!.cuentaId;
    expect(await eliminarUsuario(nueva, ana, o)).toEqual({ cuentaBorrada: true });
    expect(borradas).toEqual([nueva]);
    await expect(eliminarUsuario(ana, null, o)).rejects.toMatchObject({ status: 409, message: ULTIMO_ADMIN });
  });
});

describe("Alta de usuarios con Supabase", () => {
  const nuevo = { nombre: "  Carla   Ficticia ", correo: "Carla@ficticio.test", password: "Clave-Ficticia-9", cedula: "1234567", siglas: "PMVZ" };

  it("crea la cuenta con la contraseña del administrador y su perfil de estudiante; repetir es 409 y no cambia nada", async () => {
    expect(await altaUsuario(nuevo, o)).toEqual({ resultado: "creado" });
    expect(passwords.get("carla@ficticio.test")).toBe("Clave-Ficticia-9");
    const { filas } = await listarUsuarios({ buscar: "carla@ficticio.test" }, o);
    expect(filas).toMatchObject([{ nombre: "Carla Ficticia", cedula: "1234567", siglas: "PMVZ", rol: "mvz", perfilCompleto: true }]);
    await expect(altaUsuario({ ...nuevo, nombre: "Otra", password: "Clave-Distinta-1" }, o)).rejects.toMatchObject({ status: 409, message: CORREO_REGISTRADO });
    await expect(altaUsuario({ ...nuevo, correo: "ana@ficticio.test" }, o)).rejects.toMatchObject({ status: 409 });
    expect(passwords.get("carla@ficticio.test")).toBe("Clave-Ficticia-9");
    expect((await detalleUsuario(filas[0]!.cuentaId, o)).nombre).toBe("Carla Ficticia");
  });

  it("con cuenta solo en otra marca le da acceso y conserva su contraseña", async () => {
    await t.pg.exec("reset role");
    await t.pg.query("insert into auth.users (email) values ('otra.marca@ficticio.test')");
    await t.pg.exec("set role kiron_api");
    expect(await altaUsuario({ ...nuevo, correo: "otra.marca@ficticio.test" }, o)).toEqual({ resultado: "vinculado" });
    expect(passwords.has("otra.marca@ficticio.test")).toBe(false);
  });

  it("si Supabase Auth no responde o rechaza la contraseña, no crea nada", async () => {
    const caido: OpcionesUsuarios = { ...o, crearCuenta: async () => ({ ok: false, yaExiste: false }) };
    await expect(altaUsuario({ ...nuevo, correo: "nadie@ficticio.test" }, caido)).rejects.toMatchObject({ status: 503, message: ALTA_SIN_SERVICIO });
    const debil: OpcionesUsuarios = { ...o, crearCuenta: async () => ({ ok: false, yaExiste: false, politica: true }) };
    await expect(altaUsuario({ ...nuevo, correo: "nadie@ficticio.test" }, debil)).rejects.toMatchObject({ status: 400 });
    expect((await listarUsuarios({ buscar: "nadie@ficticio.test" }, o)).total).toBe(0);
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
    const c = await admin.patch<{ correo: string }>(`/usuarios/${id}`, { nombre: "MVZ Nombre Corregido", cedula: "", nivel: "otro", correo: "corregido@ficticio.test", password: "Clave-Ficticia-1" });
    expect(c.body.correo).toBe("corregido@ficticio.test");
    expect((await admin.patch(`/usuarios/${id}`, { nombre: "X", cedula: "", nivel: "otro", password: "corta" })).status).toBe(400);
    expect((await admin.post(`/usuarios/${id}/restablecer`)).status).toBe(404);
    expect((await get("/api/admin/usuarios", "mvz")).status).toBe(403);
  });

  it("agrega un usuario de demo, valida los datos y lo puede eliminar; el médico no tiene acceso", async () => {
    const datos = { nombre: "Persona Nueva", correo: "persona.nueva@ficticio.test", password: "Clave-Ficticia-1", siglas: "MVZ" };
    expect((await admin.post("/usuarios", { ...datos, password: "corta" })).status).toBe(400);
    expect((await admin.post("/usuarios", { ...datos, nombre: " " })).status).toBe(400);
    expect((await admin.post("/usuarios", { ...datos, correo: "no-es-correo" })).status).toBe(400);
    expect((await admin.post("/usuarios", datos)).status).toBe(201);
    expect((await admin.post("/usuarios", datos)).status).toBe(409);
    const { filas } = (await admin.get<{ filas: { cuentaId: string; siglas: string; rol: string }[] }>("/usuarios?buscar=persona.nueva")).body;
    expect(filas).toMatchObject([{ siglas: "MVZ", rol: "mvz" }]);
    expect((await admin.del(`/usuarios/${filas[0]!.cuentaId}`)).status).toBe(200);
    expect((await admin.get<{ total: number }>("/usuarios?buscar=persona.nueva")).body.total).toBe(0);
  });

  it("agrega administradores de demo y los separa de los usuarios", async () => {
    expect((await admin.post("/usuarios/administradores", { nombre: "Admin Nueva", correo: "admin.nueva@ficticio.test" })).status).toBe(400);
    expect((await admin.post("/usuarios/administradores", { nombre: "Admin Nueva", correo: "admin.nueva@ficticio.test", password: "corta" })).status).toBe(400);
    const a = await admin.post<{ resultado: string }>("/usuarios/administradores", { nombre: "Admin Nueva", correo: "admin.nueva@ficticio.test", password: "Clave-Ficticia-1" });
    expect(a.status).toBe(201);
    expect(a.body.resultado).toBe("creado");
    const admins = await admin.get<{ filas: { correo: string; rol: string }[] }>("/usuarios?estado=admin");
    expect(admins.body.filas.map((f) => f.correo)).toContain("admin.nueva@ficticio.test");
    const medicos = await admin.get<{ filas: { rol: string }[] }>("/usuarios?estado=medicos");
    expect(medicos.body.filas.every((f) => f.rol === "mvz")).toBe(true);
    expect((await admin.post("/usuarios/administradores", { nombre: "", correo: "no-es-correo" })).status).toBe(400);
  });

  it("agrega un administrador sin nombre y le quita el rol desde Editar", async () => {
    expect((await admin.post("/usuarios/administradores", { correo: "sin.nombre@ficticio.test", password: "Clave-Ficticia-1" })).status).toBe(201);
    const fila = (await admin.get<{ filas: { cuentaId: string; correo: string; nombre: string | null }[] }>("/usuarios?estado=admin")).body.filas.find(
      (f) => f.correo === "sin.nombre@ficticio.test",
    )!;
    expect(fila.nombre).toBeNull();
    const q = await admin.post<{ rol: string; correo: string }>(`/usuarios/${fila.cuentaId}/quitar-admin`, {});
    expect(q.status).toBe(200);
    expect(q.body).toMatchObject({ rol: "mvz", correo: "sin.nombre@ficticio.test" });
    expect((await admin.get<{ filas: { correo: string }[] }>("/usuarios?estado=admin")).body.filas.map((f) => f.correo)).not.toContain("sin.nombre@ficticio.test");
    expect((await admin.post("/usuarios/demo-a1/quitar-admin", {})).status).toBe(409);
    expect((await admin.post("/usuarios/demo-1/quitar-admin", {})).status).toBe(409);
  });

  it("elimina usuarios y protege al último administrador", async () => {
    const lista = await admin.get<{ total: number; filas: { cuentaId: string }[] }>("/usuarios?estado=medicos");
    const r = await admin.del<{ cuentaBorrada: boolean }>(`/usuarios/${lista.body.filas[0]!.cuentaId}`);
    expect(r.status).toBe(200);
    expect((await admin.get<{ total: number }>("/usuarios?estado=medicos")).body.total).toBe(lista.body.total - 1);
    expect((await admin.del("/usuarios/demo-a1")).status).toBe(409);
  });

  it("valida filtros, ids y datos", async () => {
    expect((await admin.get("/usuarios?estado=borrados")).status).toBe(400);
    expect((await admin.get("/usuarios/no-es-id")).status).toBe(400);
    expect((await admin.get("/usuarios/demo-99999")).status).toBe(404);
    expect((await admin.patch("/usuarios/demo-1", { nombre: "", cedula: null, nivel: "otro" })).status).toBe(400);
    expect((await admin.patch("/usuarios/demo-1", { nombre: "X", cedula: null, nivel: "admin" })).status).toBe(400);
  });
});
