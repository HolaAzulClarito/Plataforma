/* Etapa 2, Bloque 2 (20261204000200_auth_kiron_api.sql): permisos de kiron_api para la autenticación, hash borrado al
   migrar la contraseña de WordPress, actualizado_en automático y limpieza de intentos de login. Solo datos ficticios. */
import { afterEach, describe, expect, it } from "vitest";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";

let t: TestDb | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await t!.pg.query<T>(sql, params)).rows;
const priv = async (sql: string, params: unknown[] = []) => (await q<{ ok: boolean }>(`select ${sql} as ok`, params))[0]!.ok;

/* Ejecuta como kiron_api (RLS y permisos reales) y siempre regresa al rol de pruebas. */
const comoApi = async <T>(fn: () => Promise<T>): Promise<T> => {
  await t!.pg.exec("set role kiron_api");
  try {
    return await fn();
  } finally {
    await t!.pg.exec("reset role");
  }
};
const falla = async (sql: string, params: unknown[] = []) => {
  await expect(t!.pg.query(sql, params)).rejects.toThrow(/permission denied|permiso denegado/i);
};

const HASH = "a".repeat(64);
const CORREO = "persona1@ficticio.test";

/* Persona ficticia con perfil en Kirón y contraseña de WordPress pendiente de migrar. */
const preparar = async () => {
  t = await createTestDb();
  const id = await fakeAccount(t.pg, 1);
  await q("insert into public.perfiles (cuenta_id, marca, nombre, actualizado_en) values ($1, 'kiron', 'Persona Ficticia', '2020-01-01T00:00:00Z')", [id]);
  await q("insert into legado.usuarios (marca, wp_id, email, cuenta_id) values ('kiron', 1, $1, $2)", [CORREO, id]);
  await q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 1, $1, 'phpass', '$P$ficticio')", [CORREO]);
  return id;
};

describe("Permisos de kiron_api", () => {
  it("perfiles: lee y edita solo nombre, cédula, nivel, perfil_completo y actualizado_en", async () => {
    t = await createTestDb();
    expect(await priv("has_table_privilege('kiron_api', 'public.perfiles', 'select')")).toBe(true);
    for (const col of ["nombre", "cedula", "nivel", "perfil_completo", "actualizado_en"]) {
      expect(await priv("has_column_privilege('kiron_api', 'public.perfiles', $1, 'update')", [col]), col).toBe(true);
    }
    for (const col of ["rol", "marca", "cuenta_id", "ocupacion_original", "creado_en"]) {
      expect(await priv("has_column_privilege('kiron_api', 'public.perfiles', $1, 'update')", [col]), col).toBe(false);
    }
    for (const p of ["insert", "delete", "truncate"]) expect(await priv("has_table_privilege('kiron_api', 'public.perfiles', $1)", [p]), p).toBe(false);
  }, 60_000);

  it("intentos_login: inserta y lee; no edita ni borra", async () => {
    t = await createTestDb();
    for (const p of ["select", "insert"]) expect(await priv("has_table_privilege('kiron_api', 'public.intentos_login', $1)", [p]), p).toBe(true);
    for (const p of ["update", "delete", "truncate"]) expect(await priv("has_table_privilege('kiron_api', 'public.intentos_login', $1)", [p]), p).toBe(false);
  }, 60_000);

  it("funciones: kiron_api ejecuta las de contraseñas y la limpieza; anon y authenticated, ninguna; nadie salvo service_role anonimiza", async () => {
    t = await createTestDb();
    const fns = ["legado.legado_hashes_por_email(text)", "legado.legado_marcar_migrado(text, bigint)", "public.limpiar_intentos_login(integer)"];
    for (const fn of fns) {
      expect(await priv("has_function_privilege('kiron_api', $1, 'execute')", [fn]), fn).toBe(true);
      expect(await priv("has_function_privilege('service_role', $1, 'execute')", [fn]), fn).toBe(true);
      for (const rol of ["anon", "authenticated"]) expect(await priv("has_function_privilege($1, $2, 'execute')", [rol, fn]), `${rol} ${fn}`).toBe(false);
    }
    for (const fn of ["legado.tr_password_migrada()", "public.tr_perfiles_actualizado_en()"]) {
      for (const rol of ["anon", "authenticated"]) expect(await priv("has_function_privilege($1, $2, 'execute')", [rol, fn]), `${rol} ${fn}`).toBe(false);
    }
    expect(await priv("has_function_privilege('kiron_api', 'legado.anonimizar_cuenta(uuid, text)', 'execute')")).toBe(false);
  }, 60_000);

  it("con RLS real: edita el perfil pero no el rol, no da de alta ni borra, y no lee tablas de legado", async () => {
    const id = await preparar();
    await comoApi(async () => {
      expect(await q("select nombre, rol from public.perfiles where cuenta_id = $1", [id])).toEqual([{ nombre: "Persona Ficticia", rol: "mvz" }]);
      await q("update public.perfiles set nombre = 'Otro Nombre', cedula = '1234567', nivel = 'estudiante', perfil_completo = true where cuenta_id = $1", [id]);
      await falla("update public.perfiles set rol = 'admin' where cuenta_id = $1", [id]);
      await falla("insert into public.perfiles (cuenta_id, marca) values ($1, 'petspharma')", [id]);
      await falla("delete from public.perfiles where cuenta_id = $1", [id]);
      await falla("select * from legado.password_legado");
      await falla("select * from legado.usuarios");
    });
    expect(await q("select nombre, cedula, nivel, perfil_completo, rol from public.perfiles where cuenta_id = $1", [id])).toEqual([
      { nombre: "Otro Nombre", cedula: "1234567", nivel: "estudiante", perfil_completo: true, rol: "mvz" },
    ]);
  }, 60_000);

  it("con RLS real: registra y consulta intentos de login, pero no los borra", async () => {
    t = await createTestDb();
    await comoApi(async () => {
      await q("insert into public.intentos_login (marca, correo_hash, exitoso) values ('kiron', $1, false)", [HASH]);
      expect(await q("select count(*)::int as n from public.intentos_login where correo_hash = $1", [HASH])).toEqual([{ n: 1 }]);
      await falla("delete from public.intentos_login");
      await falla("update public.intentos_login set exitoso = true");
    });
  }, 60_000);
});

describe("Contraseñas de WordPress: el hash se borra al migrar", () => {
  it("kiron_api lee el hash pendiente, lo marca como migrado y el hash queda en null", async () => {
    const id = await preparar();
    await comoApi(async () => {
      const pendientes = await q("select marca, wp_id::int, formato, hash, cuenta_id from legado.legado_hashes_por_email($1)", [" PERSONA1@ficticio.test "]);
      expect(pendientes).toEqual([{ marca: "kiron", wp_id: 1, formato: "phpass", hash: "$P$ficticio", cuenta_id: id }]);
      await q("select legado.legado_marcar_migrado('kiron', 1)");
      expect(await q("select * from legado.legado_hashes_por_email($1)", [CORREO])).toEqual([]);
    });
    const [p] = await q<{ hash: string | null; migrado_en: Date | null }>("select hash, migrado_en from legado.password_legado where wp_id = 1");
    expect(p!.hash).toBeNull();
    expect(p!.migrado_en).not.toBeNull();
  }, 60_000);

  it("marcar dos veces no cambia la fecha de migración", async () => {
    await preparar();
    await q("select legado.legado_marcar_migrado('kiron', 1)");
    const [a] = await q<{ m: string }>("select migrado_en::text as m from legado.password_legado where wp_id = 1");
    await q("select legado.legado_marcar_migrado('kiron', 1)");
    expect(await q("select migrado_en::text as m from legado.password_legado where wp_id = 1")).toEqual([a]);
  }, 60_000);

  it("solo una contraseña migrada puede quedar sin hash", async () => {
    t = await createTestDb();
    await q("insert into legado.usuarios (marca, wp_id, email) values ('kiron', 2, 'persona2@ficticio.test')");
    await expect(q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 2, 'persona2@ficticio.test', 'phpass', null)")).rejects.toThrow(/password_legado_hash_check/);
  }, 60_000);

  it("una nueva carga (upsert de importar-legado.mjs) no regresa el hash de una contraseña ya migrada", async () => {
    await preparar();
    await q("select legado.legado_marcar_migrado('kiron', 1)");
    await q(
      `insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 1, $1, 'phpass', '$P$ficticio')
       on conflict (marca, wp_id) do update set email = excluded.email, formato = excluded.formato, hash = excluded.hash`,
      [CORREO],
    );
    const [p] = await q<{ hash: string | null; migrado: boolean }>("select hash, migrado_en is not null as migrado from legado.password_legado where wp_id = 1");
    expect(p).toEqual({ hash: null, migrado: true });
    expect(await q("select * from legado.legado_hashes_por_email($1)", [CORREO])).toEqual([]);
  }, 60_000);

  it("una contraseña pendiente sí se actualiza en una nueva carga", async () => {
    await preparar();
    await q("update legado.password_legado set hash = '$P$otro-ficticio' where wp_id = 1");
    expect(await q("select hash from legado.password_legado where wp_id = 1")).toEqual([{ hash: "$P$otro-ficticio" }]);
  }, 60_000);

  it("H-024 sigue igual: borrar la cuenta elimina la fila de contraseña, migrada o no", async () => {
    const id = await preparar();
    await q("select legado.legado_marcar_migrado('kiron', 1)");
    await q("delete from auth.users where id = $1", [id]);
    expect(await q("select * from legado.password_legado")).toEqual([]);
    expect(await q("select marca, wp_id::int from legado.anonimizaciones")).toEqual([{ marca: "kiron", wp_id: 1 }]);
  }, 60_000);
});

describe("perfiles.actualizado_en", () => {
  it("se actualiza sola en cada UPDATE, aunque el cliente mande otra fecha", async () => {
    const id = await preparar();
    const antes = await q<{ a: Date; c: Date }>("select actualizado_en as a, creado_en as c from public.perfiles where cuenta_id = $1", [id]);
    expect(new Date(antes[0]!.a).toISOString()).toBe("2020-01-01T00:00:00.000Z");

    await comoApi(() => q("update public.perfiles set nombre = 'Nuevo', actualizado_en = '2000-01-01T00:00:00Z' where cuenta_id = $1", [id]));
    const [d] = await q<{ a: Date; c: Date; reciente: boolean }>(
      "select actualizado_en as a, creado_en as c, actualizado_en > now() - interval '1 minute' as reciente from public.perfiles where cuenta_id = $1",
      [id],
    );
    expect(d!.reciente).toBe(true);
    expect(new Date(d!.c).toISOString()).toBe(new Date(antes[0]!.c).toISOString()); // creado_en no cambia
  }, 60_000);
});

describe("public.limpiar_intentos_login", () => {
  const intento = (dias: number) =>
    q("insert into public.intentos_login (marca, correo_hash, exitoso, creado_en) values ('kiron', $1, false, now() - make_interval(days => $2))", [HASH, dias]);

  it("por defecto borra los de más de 30 días y devuelve cuántos borró", async () => {
    t = await createTestDb();
    for (const d of [45, 31, 29, 0]) await intento(d);
    expect(await q("select public.limpiar_intentos_login() as n")).toEqual([{ n: 2 }]);
    expect(await q("select count(*)::int as n from public.intentos_login")).toEqual([{ n: 2 }]);
  }, 60_000);

  it("acepta otra ventana y kiron_api la puede ejecutar aunque no tenga DELETE", async () => {
    t = await createTestDb();
    for (const d of [10, 3, 0]) await intento(d);
    await comoApi(async () => {
      expect(await q("select public.limpiar_intentos_login(5) as n")).toEqual([{ n: 1 }]);
      expect(await q("select public.limpiar_intentos_login(5) as n")).toEqual([{ n: 0 }]);
    });
    expect(await q("select count(*)::int as n from public.intentos_login")).toEqual([{ n: 2 }]);
  }, 60_000);

  it("rechaza ventanas de 0, negativas o nulas sin borrar nada", async () => {
    t = await createTestDb();
    await intento(0);
    for (const d of ["0", "-1", "null"]) await expect(q(`select public.limpiar_intentos_login(${d})`)).rejects.toThrow(/p_dias debe ser 1 o más/);
    expect(await q("select count(*)::int as n from public.intentos_login")).toEqual([{ n: 1 }]);
  }, 60_000);
});

describe("public.registrar_perfil (registro desde la plataforma)", () => {
  const alta = (id: string, nombre: string | null, nivel: string | null = "estudiante", privacidad = true) =>
    comoApi(() => q<{ creado: boolean }>("select public.registrar_perfil($1, 'kiron', $2, '1234', $3, $4) as creado", [id, nombre, nivel, privacidad]));

  it("kiron_api la ejecuta; anon y authenticated no. Crea rol mvz completo con la fecha del aviso", async () => {
    t = await createTestDb();
    expect(await priv("has_function_privilege('kiron_api', 'public.registrar_perfil(uuid, text, text, text, text, boolean)', 'execute')")).toBe(true);
    for (const r of ["anon", "authenticated"]) {
      expect(await priv(`has_function_privilege('${r}', 'public.registrar_perfil(uuid, text, text, text, text, boolean)', 'execute')`), r).toBe(false);
    }
    const id = await fakeAccount(t.pg, 1);
    expect(await alta(id, "  Persona   Ficticia ")).toEqual([{ creado: true }]);
    const [p] = await q<{ nombre: string; rol: string; perfil_completo: boolean; privacidad_aceptada_en: Date | null }>(
      "select nombre, rol, perfil_completo, privacidad_aceptada_en from public.perfiles where cuenta_id = $1",
      [id],
    );
    expect(p).toMatchObject({ nombre: "Persona Ficticia", rol: "mvz", perfil_completo: true });
    expect(p!.privacidad_aceptada_en).not.toBeNull();
  }, 60_000);

  it("con siglas: las guarda y el perfil queda completo con el nombre; sin siglas usa las de WordPress solo si son MVZ, PMVZ o EMVZ", async () => {
    t = await createTestDb();
    const id = await fakeAccount(t.pg, 9101);
    await comoApi(() => q("select public.registrar_perfil($1, 'kiron', 'Persona Siglas', null, 'sin_dato', true, '  M.V.Z.  Esp. ')", [id]));
    expect(await q("select siglas, perfil_completo from public.perfiles where cuenta_id = $1", [id])).toEqual([{ siglas: "M.V.Z. Esp.", perfil_completo: true }]);
    const casos: Array<[string, string | null]> = [["M.V.Z.", "MVZ"], ["pmvz", "PMVZ"], ["EMVZ", "EMVZ"], ["Estudiante MVZ", null], ["Posgrado", null]];
    for (const [i, [texto, siglas]] of casos.entries()) {
      const c = await fakeAccount(t.pg, 9110 + i);
      await q("insert into public.perfiles (cuenta_id, marca, ocupacion_original) values ($1, 'kiron', $2)", [c, texto]);
      expect(await q("select siglas from public.perfiles where cuenta_id = $1", [c]), texto).toEqual([{ siglas }]);
    }
  }, 60_000);

  it("nunca toca un perfil existente (tampoco el de un admin) y rechaza niveles desconocidos", async () => {
    t = await createTestDb();
    const id = await fakeAccount(t.pg, 1);
    await q("insert into public.perfiles (cuenta_id, marca, nombre, rol) values ($1, 'kiron', 'Admin Ficticio', 'admin')", [id]);
    expect(await alta(id, "Otro Nombre")).toEqual([{ creado: false }]);
    expect(await q("select nombre, rol from public.perfiles where cuenta_id = $1", [id])).toEqual([{ nombre: "Admin Ficticio", rol: "admin" }]);
    const otro = await fakeAccount(t.pg, 2);
    await expect(alta(otro, "Persona", "admin")).rejects.toThrow(/nivel inválido/);
  }, 60_000);

  it("sin datos crea un perfil incompleto", async () => {
    t = await createTestDb();
    const id = await fakeAccount(t.pg, 1);
    expect(await alta(id, null, null)).toEqual([{ creado: true }]);
    expect(await q("select nombre, nivel, perfil_completo from public.perfiles where cuenta_id = $1", [id])).toEqual([{ nombre: null, nivel: "sin_dato", perfil_completo: false }]);
  }, 60_000);
});
