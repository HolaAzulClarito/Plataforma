/* Base de la migración de WordPress (20261207000000_constancias_alta_perfil.sql): public.constancias, lectura de legado
   para kiron_api y legado.alta_perfil. Postgres en memoria con las migraciones reales. Solo datos ficticios (.test). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, fakeAccount, MIGRATIONS_DIR, type TestDb } from "./db/pglite";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(async () => t?.close());

const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await t.pg.query<T>(sql, params)).rows;
const priv = async (sql: string, params: unknown[] = []) => (await q<{ ok: boolean }>(`select ${sql} as ok`, params))[0]!.ok;
const falla = async (sql: string, params: unknown[] = [], re: RegExp = /./) => {
  await expect(t.pg.query(sql, params)).rejects.toThrow(re);
};
/* Ejecuta como kiron_api (RLS y permisos reales) y siempre regresa al rol de pruebas. */
const como = async <T>(rol: string, fn: () => Promise<T>): Promise<T> => {
  await t.pg.exec(`set role ${rol}`);
  try {
    return await fn();
  } finally {
    await t.pg.exec("reset role");
  }
};

let n = 100;
const cuenta = () => fakeAccount(t.pg, n++);

describe("public.constancias", () => {
  it("acepta folios KI- y cert_hash de Tutor; rechaza otros formatos, tipos y orígenes", async () => {
    await q("insert into public.constancias (folio, tipo, ref, titulo, fecha, origen) values ('KI-2026-000901', 'curso', 'curso-ficticio', 'Curso ficticio', '2026-12-07', 'academia')");
    await q("insert into public.constancias (folio, tipo, ref, titulo, fecha, origen, folio_original) values ('94892857b061ae68', 'curso', 'curso-ficticio', 'Curso ficticio', '2025-01-10', 'migrada', null)");
    for (const folio of ["ki-2026-000902", "94892857B061AE68", "KI-26-1", "abc", ""]) {
      await falla("insert into public.constancias (folio, tipo, ref, titulo, fecha, origen) values ($1, 'curso', 'x', 'X', '2026-01-01', 'academia')", [folio]);
    }
    await falla("insert into public.constancias (folio, tipo, ref, titulo, fecha, origen) values ('KI-2026-000903', 'taller', 'x', 'X', '2026-01-01', 'academia')");
    await falla("insert into public.constancias (folio, tipo, ref, titulo, fecha, origen) values ('KI-2026-000904', 'curso', 'x', 'X', '2026-01-01', 'wordpress')");
  });

  it("folio_original es único cuando existe", async () => {
    await q("insert into public.constancias (folio, tipo, ref, titulo, fecha, origen, folio_original) values ('KI-2026-000905', 'webinar', 'w', 'W', '2026-01-01', 'migrada', 'abcdef0123456789')");
    await falla("insert into public.constancias (folio, tipo, ref, titulo, fecha, origen, folio_original) values ('KI-2026-000906', 'webinar', 'w', 'W', '2026-01-01', 'migrada', 'abcdef0123456789')");
  });

  it("H-024: borrar la cuenta no borra la constancia; solo la desvincula", async () => {
    const id = await cuenta();
    await q("insert into public.constancias (folio, cuenta_id, tipo, ref, titulo, fecha, origen) values ('KI-2026-000907', $1, 'curso', 'c', 'C', '2026-01-01', 'academia')", [id]);
    await q("delete from auth.users where id = $1", [id]);
    expect(await q("select folio, cuenta_id from public.constancias where folio = 'KI-2026-000907'")).toEqual([{ folio: "KI-2026-000907", cuenta_id: null }]);
  });

  it("RLS activo; anon y authenticated sin permisos; kiron_api solo lee (emite con la función, 20261211000000)", async () => {
    const [r] = await q<{ rls: boolean }>("select relrowsecurity as rls from pg_class where oid = 'public.constancias'::regclass");
    expect(r!.rls).toBe(true);
    for (const rol of ["anon", "authenticated"]) {
      expect(await priv("has_table_privilege($1, 'public.constancias', 'select,insert,update,delete,truncate')", [rol]), rol).toBe(false);
    }
    expect(await priv("has_table_privilege('kiron_api', 'public.constancias', 'select')", [])).toBe(true);
    expect(await priv("has_table_privilege('kiron_api', 'public.constancias', 'insert,update,delete,truncate')", [])).toBe(false);
    for (const rol of ["anon", "authenticated"]) {
      expect(await priv("has_function_privilege($1, 'public.emitir_constancias_webinar(text, uuid, timestamptz)', 'execute')", [rol]), rol).toBe(false);
    }
  });
});

describe("kiron_api en legado: solo lo necesario para verificar folios", () => {
  beforeAll(async () => {
    await q("insert into legado.usuarios (marca, wp_id, email, nombre) values ('kiron', 900001, 'persona900001@ejemplo.test', 'Persona')");
    await q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 900001, 'persona900001@ejemplo.test', 'phpass', '$P$ficticio')");
    await q(`insert into legado.cursos (marca, wp_id, slug, titulo, estado, contenido)
             values ('kiron', 901, 'curso-ficticio', 'Curso ficticio', 'publish', '{"examenes": [{"respuesta": "secreta"}]}')`);
    await q(`insert into legado.constancias_cursos (marca, folio, usuario_wp_id, curso_wp_id, emitida_en, nombre_titular)
             values ('kiron', '0123456789abcdef', 900001, 901, '2025-03-01', 'Persona Ficticia')`);
  });

  it("lee constancias de curso (con RLS) y la vista unificada con el título del curso", async () => {
    const filas = await como("kiron_api", () => q<{ folio: string }>("select folio from legado.constancias_cursos where folio = '0123456789abcdef'"));
    expect(filas).toEqual([{ folio: "0123456789abcdef" }]);
    const vista = await como("kiron_api", () =>
      q<{ folio_original: string; titulo: string }>("select folio_original, titulo from legado.constancias_unificadas where folio_original = '0123456789abcdef'"),
    );
    expect(vista).toEqual([{ folio_original: "0123456789abcdef", titulo: "Curso ficticio" }]);
  });

  it("de legado.cursos lee slug y título, pero no el contenido (preguntas y respuestas de examen)", async () => {
    expect(await como("kiron_api", () => q("select slug, titulo from legado.cursos where wp_id = 901"))).toEqual([{ slug: "curso-ficticio", titulo: "Curso ficticio" }]);
    await como("kiron_api", () => falla("select contenido from legado.cursos", [], /permission denied|permiso denegado/i));
  });

  it("no lee contraseñas, usuarios, registros de webinar ni exámenes; no escribe en legado", async () => {
    for (const tabla of ["password_legado", "usuarios", "registros_webinar", "intentos_examen", "respuestas_examen", "anonimizaciones"]) {
      await como("kiron_api", () => falla(`select * from legado.${tabla}`, [], /permission denied|permiso denegado/i));
    }
    await como("kiron_api", () => falla("update legado.constancias_cursos set nombre_titular = null", [], /permission denied|permiso denegado/i));
    await como("kiron_api", () => falla("delete from legado.constancias_cursos", [], /permission denied|permiso denegado/i));
  });

  it("anon y authenticated siguen sin acceso a legado", async () => {
    for (const rol of ["anon", "authenticated"]) {
      expect(await priv("has_table_privilege($1, 'legado.constancias_cursos', 'select')", [rol]), rol).toBe(false);
      expect(await priv("has_table_privilege($1, 'legado.constancias_unificadas', 'select')", [rol]), rol).toBe(false);
    }
  });
});

describe("legado.alta_perfil", () => {
  let wp = 800000;
  /* Persona ficticia en legado, con o sin cuenta de Supabase Auth. */
  const persona = async (o: { nombre?: string | null; apellidos?: string | null; conCuenta?: boolean } = {}) => {
    const wpId = wp++;
    const id = o.conCuenta === false ? null : await cuenta();
    await q("insert into legado.usuarios (marca, wp_id, email, nombre, apellidos, cuenta_id) values ('kiron', $1, $2, $3, $4, $5)", [
      wpId,
      `persona${wpId}@ejemplo.test`,
      o.nombre === undefined ? "Ana" : o.nombre,
      o.apellidos === undefined ? "Ficticia  López" : o.apellidos,
      id,
    ]);
    return { wpId, id };
  };
  const alta = async (wpId: number, nivel = "sin_dato", ocupacion: string | null = null) =>
    (await q<{ r: string }>("select legado.alta_perfil('kiron', $1, $2, $3) as r", [wpId, nivel, ocupacion]))[0]!.r;
  const perfil = async (id: string) =>
    (await q<{ nombre: string | null; nivel: string; ocupacion_original: string | null; perfil_completo: boolean; rol: string; cedula: string | null }>(
      "select nombre, nivel, ocupacion_original, perfil_completo, rol, cedula from public.perfiles where cuenta_id = $1 and marca = 'kiron'",
      [id],
    ))[0];

  beforeEach(async () => {
    await q("reset role");
  });

  it("guarda la cédula de WordPress si son de 1 a 8 dígitos y no pisa una existente", async () => {
    const ok = await persona();
    expect((await q<{ r: string }>("select legado.alta_perfil('kiron', $1, 'sin_dato', null, $2) as r", [ok.wpId, " 1234-567 "]))[0]!.r).toBe("creado");
    expect((await perfil(ok.id!))!.cedula).toBe("1234567");
    const mala = await persona();
    await q("select legado.alta_perfil('kiron', $1, 'sin_dato', null, $2)", [mala.wpId, "en trámite"]);
    expect((await perfil(mala.id!))!.cedula).toBeNull();
    await q("update public.perfiles set cedula = '111' where cuenta_id = $1", [ok.id]);
    await q("select legado.alta_perfil('kiron', $1, 'sin_dato', null, $2)", [ok.wpId, "999"]);
    expect((await perfil(ok.id!))!.cedula).toBe("111");
  });

  it("solo service_role la ejecuta (ni kiron_api, ni anon, ni authenticated)", async () => {
    const fn = "legado.alta_perfil(text, bigint, text, text, text)";
    expect(await priv("has_function_privilege('service_role', $1, 'execute')", [fn])).toBe(true);
    for (const rol of ["kiron_api", "anon", "authenticated"]) expect(await priv("has_function_privilege($1, $2, 'execute')", [rol, fn]), rol).toBe(false);
    const { wpId } = await persona();
    await como("kiron_api", () => falla("select legado.alta_perfil('kiron', $1, 'sin_dato', null)", [wpId], /permission denied|permiso denegado/i));
  });

  it("crea el perfil: nombre = nombre + apellidos (espacios limpios), nivel y ocupación recibidos, incompleto y mvz", async () => {
    const { wpId, id } = await persona();
    expect(await alta(wpId, "medico_veterinario", "  M.V.Z.  ")).toBe("creado");
    expect(await perfil(id!)).toEqual({ nombre: "Ana Ficticia López", nivel: "medico_veterinario", ocupacion_original: "M.V.Z.", perfil_completo: false, rol: "mvz", cedula: null });
  });

  it("sin nombre ni apellidos el perfil queda sin nombre (no usa nombre_a_mostrar)", async () => {
    const { wpId, id } = await persona({ nombre: null, apellidos: "  " });
    await q("update legado.usuarios set nombre_a_mostrar = 'usuario_de_acceso' where wp_id = $1", [wpId]);
    expect(await alta(wpId)).toBe("creado");
    expect((await perfil(id!))!.nombre).toBeNull();
  });

  it("sin nombre ni apellidos usa el nombre a mostrar si parece un nombre (20261231000300)", async () => {
    const nombreDe = async (mostrar: string) =>
      (await q<{ n: string | null }>("select legado.nombre_legado(null, '  ', $1) as n", [mostrar]))[0]!.n;
    expect(await nombreDe("Luis Fernando Vega CAstillo")).toBe("Luis Fernando Vega CAstillo");
    expect(await nombreDe("  maria  de la  luz ")).toBe("Maria De La Luz");
    expect(await nombreDe("JUAN PEREZ")).toBe("Juan Perez");
    for (const no of ["vetspharma2020", "usuario_de_acceso", "ana lopez@correo.test", "mvz juan 2021", "ana_lopez ruiz", ""]) {
      expect(await nombreDe(no)).toBeNull();
    }
    expect((await q<{ n: string }>("select legado.nombre_legado('Ana', 'López', 'otro nombre') as n"))[0]!.n).toBe("Ana López");

    const { wpId, id } = await persona({ nombre: null, apellidos: null });
    await q("update legado.usuarios set nombre_a_mostrar = 'pedro ficticio ruiz' where wp_id = $1", [wpId]);
    expect(await alta(wpId)).toBe("creado");
    expect((await perfil(id!))!.nombre).toBe("Pedro Ficticio Ruiz");
  });

  it("el llenado de la migración pone nombre a perfiles existentes sin nombre, sin pisar uno capturado", async () => {
    const sinNombre = await persona({ nombre: null, apellidos: null });
    const conNombre = await persona({ nombre: null, apellidos: null });
    for (const p of [sinNombre, conNombre]) {
      await q("update legado.usuarios set nombre_a_mostrar = 'rosa ficticia mena' where wp_id = $1", [p.wpId]);
      await q("insert into public.perfiles (cuenta_id, marca, nombre, nivel, perfil_completo) values ($1, 'kiron', null, 'sin_dato', false)", [p.id]);
    }
    await q("update public.perfiles set nombre = 'Nombre Capturado' where cuenta_id = $1", [conNombre.id]);
    await t.pg.exec(readFileSync(join(MIGRATIONS_DIR, "20261231000300_nombre_desde_usuario.sql"), "utf8"));
    expect((await perfil(sinNombre.id!))!.nombre).toBe("Rosa Ficticia Mena");
    expect((await perfil(conNombre.id!))!.nombre).toBe("Nombre Capturado");
  });

  it("es idempotente: la segunda vez no cambia nada", async () => {
    const { wpId, id } = await persona();
    expect(await alta(wpId, "estudiante", "Estudiante")).toBe("creado");
    expect(await alta(wpId, "estudiante", "Estudiante")).toBe("sin_cambios");
    expect(await q("select count(*)::int as n from public.perfiles where cuenta_id = $1", [id])).toEqual([{ n: 1 }]);
  });

  it("perfil incompleto existente: solo llena lo que falta, sin pisar lo capturado", async () => {
    const { wpId, id } = await persona();
    await q("insert into public.perfiles (cuenta_id, marca, nombre, nivel) values ($1, 'kiron', 'Nombre Capturado', 'sin_dato')", [id]);
    expect(await alta(wpId, "otro", "Zootecnista")).toBe("actualizado");
    expect(await perfil(id!)).toMatchObject({ nombre: "Nombre Capturado", nivel: "otro", ocupacion_original: "Zootecnista", perfil_completo: false });
    expect(await alta(wpId, "medico_veterinario", "MVZ")).toBe("sin_cambios"); // el nivel ya no es sin_dato
    expect((await perfil(id!))!.nivel).toBe("otro");
  });

  it("nunca sobrescribe un perfil completo", async () => {
    const { wpId, id } = await persona();
    await q("insert into public.perfiles (cuenta_id, marca, nombre, nivel, cedula, perfil_completo) values ($1, 'kiron', null, 'sin_dato', '1234567', true)", [id]);
    expect(await alta(wpId, "medico_veterinario", "MVZ")).toBe("sin_cambios");
    expect(await perfil(id!)).toMatchObject({ nombre: null, nivel: "sin_dato", ocupacion_original: null, cedula: "1234567", perfil_completo: true });
  });

  it("nunca toca el rol (un admin creado a mano sigue siendo admin)", async () => {
    const { wpId, id } = await persona();
    await q("insert into public.perfiles (cuenta_id, marca, rol) values ($1, 'kiron', 'admin')", [id]);
    expect(await alta(wpId, "medico_veterinario", "MVZ")).toBe("actualizado");
    expect((await perfil(id!))!.rol).toBe("admin");
  });

  it("sin cuenta, sin usuario o anonimizado (H-024): no crea nada", async () => {
    const sinCuenta = await persona({ conCuenta: false });
    expect(await alta(sinCuenta.wpId)).toBe("sin_cuenta");
    expect(await alta(799999)).toBe("sin_usuario");
    const anon = await persona();
    await q("insert into legado.anonimizaciones (marca, wp_id) values ('kiron', $1)", [anon.wpId]);
    expect(await alta(anon.wpId)).toBe("anonimizado");
    expect(await perfil(anon.id!)).toBeUndefined();
  });

  it("rechaza niveles fuera de la lista", async () => {
    const { wpId } = await persona();
    for (const nivel of ["mvz", "", "admin"]) await falla("select legado.alta_perfil('kiron', $1, $2, null)", [wpId, nivel], /nivel inválido/);
    await falla("select legado.alta_perfil('kiron', $1, null, null)", [wpId], /nivel inválido/);
  });
});
