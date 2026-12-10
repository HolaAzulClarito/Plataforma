/* Panel de usuarios (20261216000000_admin_usuarios.sql) y preparación del proyecto para la carga real
   (supabase/pruebas/preparar-migracion-real.sql). Postgres en memoria con las migraciones reales. Solo datos ficticios (.test). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestDb, ROOT, type TestDb } from "./db/pglite";

const PREPARAR = readFileSync(join(ROOT, "supabase", "pruebas", "preparar-migracion-real.sql"), "utf8");

let t: TestDb | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await t!.pg.query<T>(sql, params)).rows;
const count = async (from: string) => Number((await q<{ n: number }>(`select count(*)::int as n from ${from}`))[0]!.n);
const como = async <T>(rol: string, fn: () => Promise<T>): Promise<T> => {
  await t!.pg.exec(`set role ${rol}`);
  try {
    return await fn();
  } finally {
    await t!.pg.exec("reset role");
  }
};

const cuenta = async (email: string, o: { acceso?: boolean; nombre?: string | null; nivel?: string; completo?: boolean; rol?: string } = {}) => {
  const [r] = await q<{ id: string }>("insert into auth.users (email, last_sign_in_at) values ($1, $2) returning id", [email, o.acceso ? "2026-12-01T10:00:00Z" : null]);
  await q("insert into public.perfiles (cuenta_id, marca, nombre, nivel, perfil_completo, rol) values ($1, 'kiron', $2, $3, $4, $5)", [
    r!.id,
    o.nombre ?? null,
    o.nivel ?? "sin_dato",
    o.completo ?? false,
    o.rol ?? "mvz",
  ]);
  return r!.id;
};

const constancia = (folio: string, cuentaId: string | null) =>
  q("insert into public.constancias (folio, cuenta_id, tipo, ref, titulo, fecha, origen) values ($1, $2, 'curso', 'curso-ficticio', 'Curso ficticio', '2026-12-01', 'academia')", [folio, cuentaId]);

describe("Preparar el proyecto para la carga real", () => {
  it("conserva solo admin.prueba y medico.prueba (con sus certificados) y borra todo lo demás ficticio", async () => {
    t = await createTestDb({ seed: true });
    const admin = await cuenta("Admin.Prueba@kiron.test", { rol: "admin" });
    const medico = await cuenta("medico.prueba@kiron.test");
    const otra = await cuenta("persona1@ficticio.test");
    await constancia("KI-2026-000001", medico);
    await constancia("KI-2026-000002", otra);
    await constancia("KI-2026-000003", null);
    await q("insert into legado.usuarios (marca, wp_id, email, cuenta_id) values ('kiron', 1, 'persona1@ficticio.test', $1)", [otra]);
    await q("insert into public.intentos_login (marca, correo_hash, exitoso) values ('kiron', $1, true)", ["a".repeat(64)]);
    const productos = await count("public.productos");

    await t.pg.exec(PREPARAR);

    expect((await q<{ id: string }>("select id from auth.users order by email")).map((r) => r.id).sort()).toEqual([admin, medico].sort());
    expect(await count("public.perfiles")).toBe(2);
    expect((await q<{ folio: string }>("select folio from public.constancias")).map((r) => r.folio)).toEqual(["KI-2026-000001"]);
    expect(await count("legado.usuarios")).toBe(0);
    expect(await count("public.intentos_login")).toBe(0);
    expect(await count("public.productos")).toBe(productos);
    expect(await count("public.marcas")).toBe(3);
  }, 60_000);

  it("si ya hay una cuenta real, falla y no borra nada", async () => {
    t = await createTestDb();
    await cuenta("medico.prueba@kiron.test");
    await cuenta("persona1@ficticio.test");
    await q("insert into auth.users (email) values ('alguien@ejemplo.com')");
    await expect(t.pg.exec(PREPARAR)).rejects.toThrow(/no son ficticias/);
    await t.pg.exec("rollback");
    expect(await count("auth.users")).toBe(3);
  }, 60_000);
});

describe("Funciones del panel de usuarios", () => {
  const sembrar = async () => {
    t = await createTestDb();
    const ana = await cuenta("ana@ficticio.test", { nombre: "Ana Ficticia", nivel: "medico_veterinario", completo: true, acceso: true });
    const beto = await cuenta("beto@ficticio.test", { nombre: "Beto Ficticio", nivel: "estudiante" });
    await cuenta("admin.prueba@kiron.test", { nombre: "Equipo", rol: "admin", acceso: true });
    await q("update public.perfiles set cedula = '1234567' where cuenta_id = $1", [ana]);
    /* Beto viene de WordPress y no ha usado su contraseña. */
    await q("insert into legado.usuarios (marca, wp_id, email, cuenta_id, registrado_en, ciudad) values ('kiron', 7, 'beto@ficticio.test', $1, '2020-05-01', 'Ciudad Ficticia')", [beto]);
    await q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 7, 'beto@ficticio.test', 'phpass', $1)", ["$P$B" + "x".repeat(30)]);
    return { ana, beto };
  };
  const lista = (args: string, params: unknown[] = []) => q<Record<string, unknown>>(`select * from public.admin_usuarios(${args})`, params);

  it("lista, busca, filtra y pagina con el total", async () => {
    await sembrar();
    expect((await lista("'kiron'")).length).toBe(3);
    expect(Number((await lista("'kiron', null, null, 'todos', 1, 0"))[0]!.total)).toBe(3);
    expect((await lista("'kiron', 'BETO'")).map((r) => r.correo)).toEqual(["beto@ficticio.test"]);
    expect((await lista("'kiron', '1234567'")).map((r) => r.correo)).toEqual(["ana@ficticio.test"]);
    expect((await lista("'kiron', null, 'estudiante'")).length).toBe(1);
    expect((await lista("'kiron', null, null, 'sin_acceso'")).map((r) => r.correo)).toEqual(["beto@ficticio.test"]);
    expect((await lista("'kiron', null, null, 'admin'")).map((r) => r.correo)).toEqual(["admin.prueba@kiron.test"]);
    const [beto] = await lista("'kiron', null, null, 'wp_pendiente'");
    expect(beto).toMatchObject({ correo: "beto@ficticio.test", origen: "wordpress", wp_pendiente: true });
    expect(await lista("'petspharma'")).toEqual([]);
  }, 60_000);

  it("resumen y detalle; nunca devuelven el hash", async () => {
    const { beto } = await sembrar();
    const [r] = await q<Record<string, unknown>>("select * from public.admin_resumen_usuarios('kiron')");
    expect(Object.fromEntries(Object.entries(r!).map(([k, v]) => [k, Number(v)]))).toEqual({ total: 3, activos: 2, wp_pendiente: 1, perfil_incompleto: 2, admins: 1, wordpress: 1 });
    const [d] = await q<Record<string, unknown>>("select * from public.admin_usuario('kiron', $1)", [beto]);
    expect(d).toMatchObject({ correo: "beto@ficticio.test", ciudad: "Ciudad Ficticia", certificados: expect.anything() });
    expect(JSON.stringify(d)).not.toContain("$P$B");
  }, 60_000);

  it("kiron_api ejecuta las funciones pero no lee la vista; anon y authenticated no ejecutan nada", async () => {
    await sembrar();
    expect((await como("kiron_api", () => lista("'kiron'"))).length).toBe(3);
    await expect(como("kiron_api", () => q("select * from legado.v_admin_usuarios"))).rejects.toThrow(/permission denied|permiso denegado/i);
    for (const rol of ["anon", "authenticated"]) {
      await expect(como(rol, () => lista("'kiron'"))).rejects.toThrow(/permission denied|permiso denegado/i);
    }
  }, 60_000);

  it("la vista medicos excluye administradores", async () => {
    await sembrar();
    expect((await lista("'kiron', null, null, 'medicos'")).map((r) => r.correo).sort()).toEqual(["ana@ficticio.test", "beto@ficticio.test"]);
  }, 60_000);
});

describe("public.admin_alta_administrador", () => {
  const alta = async (correo: string, nombre = "Persona Admin") =>
    (await q<{ r: string }>("select public.admin_alta_administrador('kiron', $1, $2) as r", [correo, nombre]))[0]!.r;
  const rol = async (correo: string) =>
    (await q<{ rol: string; nombre: string | null }>("select p.rol, p.nombre from public.perfiles p join auth.users a on a.id = p.cuenta_id where a.email = $1", [correo]))[0];

  it("sin cuenta avisa; con cuenta nueva crea el perfil admin; promueve a un médico sin perder su nombre; repetir no cambia nada", async () => {
    t = await createTestDb();
    expect(await alta("nueva@ficticio.test")).toBe("sin_cuenta");
    await q("insert into auth.users (email) values ('nueva@ficticio.test')");
    expect(await alta("NUEVA@ficticio.test", "  Nueva   Admin ")).toBe("creado");
    expect(await rol("nueva@ficticio.test")).toEqual({ rol: "admin", nombre: "Nueva Admin" });
    await cuenta("medico@ficticio.test", { nombre: "Médico Original" });
    expect(await alta("medico@ficticio.test", "Otro Nombre")).toBe("promovido");
    expect(await rol("medico@ficticio.test")).toEqual({ rol: "admin", nombre: "Médico Original" });
    expect(await alta("medico@ficticio.test")).toBe("ya_era_admin");
    /* Sin nombre (el formulario ya no lo pide): perfil admin sin nombre e incompleto. */
    await q("insert into auth.users (email) values ('sin.nombre@ficticio.test')");
    expect((await q<{ r: string }>("select public.admin_alta_administrador('kiron', 'sin.nombre@ficticio.test') as r"))[0]!.r).toBe("creado");
    expect(await rol("sin.nombre@ficticio.test")).toEqual({ rol: "admin", nombre: null });
  }, 60_000);

  it("kiron_api la ejecuta; anon y authenticated no; kiron_api sigue sin poder escribir el rol directo", async () => {
    t = await createTestDb();
    const id = await cuenta("medico@ficticio.test");
    expect(await como("kiron_api", () => alta("medico@ficticio.test"))).toBe("promovido");
    for (const r of ["anon", "authenticated"]) await expect(como(r, () => alta("medico@ficticio.test"))).rejects.toThrow(/permission denied|permiso denegado/i);
    await expect(como("kiron_api", () => q("update public.perfiles set rol = 'mvz' where cuenta_id = $1", [id]))).rejects.toThrow(/permission denied|permiso denegado/i);
  }, 60_000);
});

describe("public.admin_eliminar_perfil", () => {
  it("borra el perfil de la marca, dice cuántos quedan en otras marcas y anonimiza su legado (H-024)", async () => {
    t = await createTestDb();
    const id = await cuenta("doble@ficticio.test", { nombre: "Doble Marca" });
    await q("insert into public.perfiles (cuenta_id, marca) values ($1, 'petspharma')", [id]);
    await q("insert into legado.usuarios (marca, wp_id, email, nombre, cuenta_id) values ('kiron', 5, 'doble@ficticio.test', 'Doble', $1)", [id]);
    await constancia("KI-2026-000010", id);
    const borrar = (cuentaId: string) => q<{ n: number | null }>("select public.admin_eliminar_perfil('kiron', $1) as n", [cuentaId]);
    expect((await como("kiron_api", () => borrar(id)))[0]!.n).toBe(1);
    expect(await count("public.perfiles where marca = 'kiron'")).toBe(0);
    expect((await q<{ nombre: string | null }>("select nombre from legado.usuarios where wp_id = 5"))[0]!.nombre).toBeNull();
    expect((await borrar(id))[0]!.n).toBeNull();
    /* El certificado sigue con su folio. */
    expect(await count("public.constancias where folio = 'KI-2026-000010'")).toBe(1);
    for (const r of ["anon", "authenticated"]) await expect(como(r, () => borrar(id))).rejects.toThrow(/permission denied|permiso denegado/i);
    await expect(como("kiron_api", () => q("delete from public.perfiles where cuenta_id = $1", [id]))).rejects.toThrow(/permission denied|permiso denegado/i);
  }, 60_000);
});

describe("public.admin_quitar_administrador", () => {
  it("regresa al administrador a médico con sus datos; nunca deja la marca sin administradores; solo kiron_api", async () => {
    t = await createTestDb();
    const a = await cuenta("a@ficticio.test", { nombre: "Admin A", rol: "admin" });
    const b = await cuenta("b@ficticio.test", { nombre: "Admin B", rol: "admin" });
    const m = await cuenta("m@ficticio.test", { nombre: "Médico" });
    const quitar = async (id: string) => (await q<{ r: string | null }>("select public.admin_quitar_administrador('kiron', $1) as r", [id]))[0]!.r;
    expect(await como("kiron_api", () => quitar(b))).toBe("quitado");
    expect((await q<{ rol: string; nombre: string }>("select rol, nombre from public.perfiles where cuenta_id = $1", [b]))[0]).toEqual({ rol: "mvz", nombre: "Admin B" });
    expect(await quitar(m)).toBe("no_era_admin");
    expect(await quitar(a)).toBe("ultimo_admin");
    expect(await quitar("00000000-0000-0000-0000-000000000000")).toBeNull();
    for (const r of ["anon", "authenticated"]) await expect(como(r, () => quitar(a))).rejects.toThrow(/permission denied|permiso denegado/i);
  }, 60_000);
});


describe("public.admin_sincronizar_legado", () => {
  it("pasa el legado al correo nuevo, retira la contraseña de WordPress y solo la ejecuta kiron_api", async () => {
    t = await createTestDb();
    const id = await cuenta("wp@ficticio.test");
    await q("insert into legado.usuarios (marca, wp_id, email, cuenta_id) values ('kiron', 7, 'wp@ficticio.test', $1)", [id]);
    await q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 7, 'wp@ficticio.test', 'phpass', $1)", ["$P$B" + "z".repeat(30)]);
    const sync = (correo: string | null, pw: boolean) => q("select public.admin_sincronizar_legado($1, $2, $3)", [id, correo, pw]);
    await como("kiron_api", () => sync(" WP.Nuevo@ficticio.test ", false));
    expect((await q<{ hash: string | null }>("select hash from legado.legado_hashes_por_email('wp.nuevo@ficticio.test')")).length).toBe(1);
    expect((await q("select 1 from legado.legado_hashes_por_email('wp@ficticio.test')")).length).toBe(0);
    await como("kiron_api", () => sync(null, true));
    expect((await q("select 1 from legado.legado_hashes_por_email('wp.nuevo@ficticio.test')")).length).toBe(0);
    for (const r of ["anon", "authenticated"]) await expect(como(r, () => sync(null, true))).rejects.toThrow(/permission denied|permiso denegado/i);
  }, 60_000);
});
