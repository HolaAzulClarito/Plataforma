/* Migraciones de supabase/migrations aplicadas sobre Postgres en memoria: orden, seguridad (RLS y permisos),
   restricciones de marcas, perfiles e intentos de login, y que el espejo de Drizzle coincida con el SQL. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import * as schema from "../src/db/schema";
import { createTestDb, fakeAccount, migrationFiles, type TestDb } from "./db/pglite";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(async () => t?.close());

const q = async <T>(sql: string, params: unknown[] = []) => (await t.pg.query<T>(sql, params)).rows;
const fails = async (sql: string, params: unknown[] = []) => {
  await expect(t.pg.query(sql, params)).rejects.toThrow();
};

describe("Migraciones", () => {
  it("se aplican en orden: catálogo, marcas, legado, perfiles, rol de la API, H-024, productos administrables, auth", () => {
    expect(migrationFiles()).toEqual([
      "20261201000000_catalogo.sql",
      "20261202000000_marcas.sql",
      "20261202000100_migracion_legado.sql",
      "20261202000200_perfiles_auth.sql",
      "20261202000300_rol_kiron_api.sql",
      "20261204000000_h024_anonimizacion.sql",
      "20261204000100_productos_admin.sql",
      "20261204000200_auth_kiron_api.sql",
      "20261207000000_constancias_alta_perfil.sql",
      "20261208000000_registro_medicos.sql",
      "20261209000000_webinars.sql",
      "20261210000000_webinars_zoom.sql",
      "20261211000000_constancias_webinars.sql",
      "20261212000000_webinars_facebook.sql",
      "20261213000000_webinars_descripcion.sql",
      "20261214000000_webinars_grado_libre.sql",
      "20261215000000_webinars_grado_opcional.sql",
      "20261216000000_admin_usuarios.sql",
      "20261217000000_admin_administradores.sql",
      "20261218000000_admin_eliminar_usuario.sql",
      "20261219000000_admin_quitar_administrador.sql",
      "20261220000000_representantes_admin.sql",
      "20261221000000_admin_datos_acceso.sql",
      "20261222000000_cursos.sql",
      "20261223000000_plantillas_constancia.sql",
      "20261224000000_admin_constancias.sql",
      "20261225000000_academia_persistente.sql",
      "20261226000000_constancia_vertical.sql",
      "20261227000000_borrar_diseno_constancia.sql",
      "20261228000000_reemplazar_plantilla_constancia.sql",
      "20261229000000_disenos_webinar_nombre.sql",
      "20261230000000_banners.sql",
      "20261231000000_perfil_telefono_foto.sql",
      "20261231000100_cursos_orden.sql",
      "20261231000200_webinar_accesos_transmision.sql",
      "20261231000300_nombre_desde_usuario.sql",
      "20261231000400_perfil_siglas.sql",
      "20261231000500_admin_alta_usuario.sql",
      "20261231000600_categorias_admin.sql",
      "20261231000700_admin_personas.sql",
      "20261231000800_webinar_registrados_datos.sql",
      "20261231000900_banners_vence.sql",
      "20261231001000_webinars_categoria_especie.sql",
      "20261231001100_cursos_fecha_baja.sql",
      "20261231001200_perfil_nombre_confirmado.sql",
      "20261231001300_webinar_vista_tardia.sql",
    ]);
  });

  it("marcas trae las tres marcas y rechaza otras", async () => {
    expect((await q<{ id: string }>("select id from public.marcas order by id")).map((r) => r.id)).toEqual(["kiron", "petspharma", "vetspharma"]);
    await fails("insert into public.marcas (id, nombre) values ('otra', 'Otra')");
  });

  it("no hay tablas ni columnas de puntos (Club MVZ cancelado)", async () => {
    const rows = await q<{ n: string }>(
      `select table_schema || '.' || table_name || '.' || column_name as n from information_schema.columns
        where table_schema in ('public', 'legado') and (table_name ilike '%punto%' or column_name ilike '%punto%'
          or table_name ilike '%canje%' or column_name ilike '%canje%' or table_name ilike '%premio%')`,
    );
    expect(rows).toEqual([]);
  });
});

describe("Seguridad", () => {
  it("todas las tablas de public y legado tienen RLS activo", async () => {
    const sinRls = await q<{ t: string }>(
      `select n.nspname || '.' || c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where c.relkind = 'r' and n.nspname in ('public', 'legado') and not c.relrowsecurity`,
    );
    expect(sinRls).toEqual([]);
  });

  it("las políticas son de kiron_api: lectura de catálogo, marcas, perfiles e intentos; escritura en productos (ADR-009), representantes, perfiles, intentos y webinars", async () => {
    const pol = await q<{ tablename: string; cmd: string; roles: string }>(
      "select tablename, cmd, roles::text as roles from pg_policies where schemaname in ('public', 'legado') order by tablename, cmd",
    );
    expect(pol.filter((p) => p.cmd === "SELECT").map((p) => p.tablename)).toEqual([
      "academia_cursos",
      "academia_registros",
      "banner_imagenes",
      "banners",
      "categorias",
      "constancias",
      "constancias_cursos",
      "cursos",
      "intentos_login",
      "marcas",
      "paises",
      "perfiles",
      "plantillas_constancia",
      "productos",
      "representantes",
      "videos",
      "webinar_registros",
      "webinar_vistas",
      "webinars",
      "zonas_representacion",
    ]);
    expect(pol.filter((p) => p.cmd !== "SELECT").map((p) => `${p.tablename}:${p.cmd}`)).toEqual([
      "academia_cursos:DELETE",
      "academia_cursos:INSERT",
      "academia_cursos:UPDATE",
      "academia_registros:DELETE",
      "academia_registros:INSERT",
      "academia_registros:UPDATE",
      "banner_imagenes:DELETE",
      "banner_imagenes:INSERT",
      "banners:DELETE",
      "banners:INSERT",
      "banners:UPDATE",
      "categorias:DELETE",
      "categorias:INSERT",
      "intentos_login:INSERT",
      "perfiles:UPDATE",
      "plantillas_constancia:INSERT",
      "plantillas_constancia:UPDATE",
      "productos:DELETE",
      "productos:INSERT",
      "productos:UPDATE",
      "representantes:DELETE",
      "representantes:INSERT",
      "representantes:UPDATE",
      "webinar_registros:INSERT",
      "webinar_registros:UPDATE",
      "webinar_vistas:INSERT",
      "webinar_vistas:UPDATE",
      "webinars:DELETE",
      "webinars:INSERT",
      "webinars:UPDATE",
      "zonas_representacion:DELETE",
      "zonas_representacion:INSERT",
      "zonas_representacion:UPDATE",
    ]);
    for (const p of pol) expect(p.roles, p.tablename).toBe("{kiron_api}");
  });

  it("anon y authenticated no tienen permisos sobre perfiles, intentos de login ni el esquema legado", async () => {
    for (const rol of ["anon", "authenticated"]) {
      for (const tabla of ["public.perfiles", "public.intentos_login"]) {
        const [r] = await q<{ ok: boolean }>(`select has_table_privilege($1, $2, 'select,insert,update,delete') as ok`, [rol, tabla]);
        expect(r!.ok, `${rol} en ${tabla}`).toBe(false);
      }
      const [s] = await q<{ ok: boolean }>(`select has_schema_privilege($1, 'legado', 'usage') as ok`, [rol]);
      expect(s!.ok, `${rol} en legado`).toBe(false);
    }
  });

  it("las funciones de contraseñas de WordPress viven en legado, no en public", async () => {
    const fns = await q<{ f: string }>(
      "select n.nspname || '.' || p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'legado_%' order by 1",
    );
    expect(fns.map((r) => r.f)).toEqual(["legado.legado_hashes_por_email", "legado.legado_marcar_migrado"]);
  });

  it("las funciones de contraseñas de WordPress las ejecutan solo service_role y kiron_api (Etapa 2)", async () => {
    for (const fn of ["legado.legado_hashes_por_email(text)", "legado.legado_marcar_migrado(text, bigint)"]) {
      for (const rol of ["anon", "authenticated"]) {
        const [r] = await q<{ ok: boolean }>(`select has_function_privilege($1, $2, 'execute') as ok`, [rol, fn]);
        expect(r!.ok, `${rol} en ${fn}`).toBe(false);
      }
      for (const rol of ["service_role", "kiron_api"]) {
        const [r] = await q<{ ok: boolean }>(`select has_function_privilege($1, $2, 'execute') as ok`, [rol, fn]);
        expect(r!.ok, `${rol} en ${fn}`).toBe(true);
      }
    }
  });
});

describe("Rol de la API (kiron_api)", () => {
  it("existe sin login, sin saltar RLS y sin privilegios de administración", async () => {
    const [r] = await q<{ rolcanlogin: boolean; rolbypassrls: boolean; rolsuper: boolean; rolcreaterole: boolean; rolcreatedb: boolean }>(
      "select rolcanlogin, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb from pg_roles where rolname = 'kiron_api'",
    );
    expect(r).toEqual({ rolcanlogin: false, rolbypassrls: false, rolsuper: false, rolcreaterole: false, rolcreatedb: false });
  });

  it("lee catálogo y marcas; solo escribe productos y representantes (sin truncate)", async () => {
    for (const tabla of ["marcas", "paises", "videos"]) {
      const [r] = await q<{ sel: boolean; esc: boolean }>(
        "select has_table_privilege('kiron_api', $1, 'select') as sel, has_table_privilege('kiron_api', $1, 'insert,update,delete,truncate') as esc",
        [`public.${tabla}`],
      );
      expect(r, tabla).toEqual({ sel: true, esc: false });
    }
    const [p] = await q<{ sel: boolean; ins: boolean; upd: boolean; del: boolean; tru: boolean }>(
      `select has_table_privilege('kiron_api', 'public.productos', 'select') as sel, has_table_privilege('kiron_api', 'public.productos', 'insert') as ins,
              has_table_privilege('kiron_api', 'public.productos', 'update') as upd, has_table_privilege('kiron_api', 'public.productos', 'delete') as del,
              has_table_privilege('kiron_api', 'public.productos', 'truncate') as tru`,
    );
    expect(p).toEqual({ sel: true, ins: true, upd: true, del: true, tru: false });
    /* Categorías (ADR-017): alta y baja, sin renombrar. */
    const [c] = await q<{ ins: boolean; del: boolean; resto: boolean }>(
      "select has_table_privilege('kiron_api', 'public.categorias', 'insert') as ins, has_table_privilege('kiron_api', 'public.categorias', 'delete') as del, has_table_privilege('kiron_api', 'public.categorias', 'update,truncate') as resto",
    );
    expect(c).toEqual({ ins: true, del: true, resto: false });
    for (const tabla of ["zonas_representacion", "representantes"]) {
      const [r] = await q<{ esc: boolean; tru: boolean }>(
        "select has_table_privilege('kiron_api', $1, 'insert,update,delete') as esc, has_table_privilege('kiron_api', $1, 'truncate') as tru",
        [`public.${tabla}`],
      );
      expect(r, tabla).toEqual({ esc: true, tru: false });
    }
  });

  it("productos rechaza estados, inventario, existencias y SKU inválidos", async () => {
    await q("insert into public.categorias (nombre) values ('Prueba') on conflict do nothing");
    const ins = (col: string, val: string) => `insert into public.productos (slug, nombre, categoria, imagen, ${col}) values ('x-prueba', 'X', 'Prueba', '', ${val})`;
    await fails(ins("estado", "'otro'"));
    await fails(ins("inventario", "'nada'"));
    await fails(ins("existencias", "-1"));
    await q("insert into public.productos (slug, nombre, categoria, imagen, sku) values ('sku-a', 'A', 'Prueba', '', 'SKU-1')");
    await fails("insert into public.productos (slug, nombre, categoria, imagen, sku) values ('sku-b', 'B', 'Prueba', '', 'SKU-1')");
    await q("delete from public.productos where slug = 'sku-a'");
    await q("delete from public.categorias where nombre = 'Prueba'");
  });

  it("en legado solo lee lo necesario para verificar folios (constancias de curso); nada con contraseñas o contactos", async () => {
    const [s] = await q<{ ok: boolean }>("select has_schema_privilege('kiron_api', 'legado', 'usage') as ok");
    expect(s!.ok).toBe(true);
    const tablas = await q<{ t: string }>(
      `select schemaname || '.' || tablename as t from pg_tables where schemaname = 'legado'
         and has_table_privilege('kiron_api', schemaname || '.' || tablename, 'select,insert,update,delete,truncate') order by 1`,
    );
    expect(tablas.map((r) => r.t)).toEqual(["legado.constancias_cursos"]);
    /* legado.cursos: solo columnas de identificación, nunca contenido (preguntas y respuestas de examen). */
    const cols = await q<{ c: string }>(
      `select column_name as c from information_schema.columns where table_schema = 'legado' and table_name = 'cursos'
         and has_column_privilege('kiron_api', 'legado.cursos', column_name, 'select') order by 1`,
    );
    expect(cols.map((r) => r.c)).toEqual(["estado", "marca", "slug", "titulo", "wp_id"]);
  });
});

describe("Perfiles", () => {
  it("una misma cuenta tiene un perfil por marca, con rol mvz y perfil incompleto por defecto", async () => {
    const id = await fakeAccount(t.pg, 1);
    await q("insert into public.perfiles (cuenta_id, marca) values ($1, 'kiron'), ($1, 'petspharma')", [id]);
    const rows = await q<{ marca: string; rol: string; perfil_completo: boolean; nombre: string | null; nivel: string; cedula: string | null }>(
      "select marca, rol, perfil_completo, nombre, nivel, cedula from public.perfiles where cuenta_id = $1 order by marca",
      [id],
    );
    expect(rows).toEqual([
      { marca: "kiron", rol: "mvz", perfil_completo: false, nombre: null, nivel: "sin_dato", cedula: null },
      { marca: "petspharma", rol: "mvz", perfil_completo: false, nombre: null, nivel: "sin_dato", cedula: null },
    ]);
    await fails("insert into public.perfiles (cuenta_id, marca) values ($1, 'kiron')", [id]);
  });

  it("solo hay dos roles: mvz y admin", async () => {
    const id = await fakeAccount(t.pg, 2);
    await q("insert into public.perfiles (cuenta_id, marca, rol) values ($1, 'kiron', 'admin')", [id]);
    for (const rol of ["instructor", "administrator", "subscriber", "superadmin"]) {
      await fails("insert into public.perfiles (cuenta_id, marca, rol) values ($1, 'vetspharma', $2)", [id, rol]);
    }
  });

  it("nivel: solo los cuatro valores normalizados, y guarda la ocupación original", async () => {
    const id = await fakeAccount(t.pg, 4);
    await q("insert into public.perfiles (cuenta_id, marca, nivel, ocupacion_original) values ($1, 'kiron', 'medico_veterinario', 'M.V.Z.')", [id]);
    const [r] = await q<{ nivel: string; ocupacion_original: string }>("select nivel, ocupacion_original from public.perfiles where cuenta_id = $1", [id]);
    expect(r).toEqual({ nivel: "medico_veterinario", ocupacion_original: "M.V.Z." });
    await fails("insert into public.perfiles (cuenta_id, marca, nivel) values ($1, 'vetspharma', 'mvz')", [id]);
    await fails("insert into public.perfiles (cuenta_id, marca, nivel) values ($1, 'vetspharma', null)", [id]);
  });

  it("cédula: opcional, solo dígitos y hasta 8", async () => {
    const id = await fakeAccount(t.pg, 5);
    await q("insert into public.perfiles (cuenta_id, marca, cedula) values ($1, 'kiron', '12345678')", [id]);
    for (const c of ["123456789", "12a456", "", "1234 567"]) {
      await fails("insert into public.perfiles (cuenta_id, marca, cedula) values ($1, 'vetspharma', $2)", [id, c]);
    }
  });

  it("exige cuenta y marca existentes, y se borra con la cuenta", async () => {
    await fails("insert into public.perfiles (cuenta_id, marca) values (gen_random_uuid(), 'kiron')");
    const id = await fakeAccount(t.pg, 3);
    await fails("insert into public.perfiles (cuenta_id, marca) values ($1, 'otra')", [id]);
    await q("insert into public.perfiles (cuenta_id, marca) values ($1, 'kiron')", [id]);
    await q("delete from auth.users where id = $1", [id]);
    expect(await q("select 1 from public.perfiles where cuenta_id = $1", [id])).toEqual([]);
  });
});

describe("Intentos de login", () => {
  it("solo guarda un SHA-256 en hex, nunca el correo", async () => {
    const hash = "a".repeat(64);
    await q("insert into public.intentos_login (marca, correo_hash, exitoso) values ('kiron', $1, false)", [hash]);
    await fails("insert into public.intentos_login (marca, correo_hash, exitoso) values ('kiron', 'persona@ficticio.test', false)");
    await fails("insert into public.intentos_login (marca, correo_hash, exitoso) values ('kiron', $1, false)", ["A".repeat(64)]);
    const cols = await q<{ column_name: string }>("select column_name from information_schema.columns where table_name = 'intentos_login' order by ordinal_position");
    expect(cols.map((c) => c.column_name)).toEqual(["id", "marca", "correo_hash", "exitoso", "creado_en"]);
  });
});

describe("Legado", () => {
  it("crea las tablas del paquete de migración y el mapa de cursos", async () => {
    const tablas = (await q<{ t: string }>("select table_name as t from information_schema.tables where table_schema = 'legado' order by 1")).map((r) => r.t);
    expect(tablas).toEqual([
      "anonimizaciones",
      "avance_lecciones",
      "calificaciones_curso",
      "conciliacion",
      "constancias_cursos",
      "constancias_unificadas",
      "cursos",
      "inscripciones",
      "intentos_examen",
      "mapa_cursos",
      "password_legado",
      "plantillas_certificado",
      "redirecciones",
      "registros_webinar",
      "respuestas_examen",
      "usuarios",
      "v_admin_usuarios",
      "webinars",
    ]);
  });

  it("mapa_cursos: un slug por curso de WordPress y marca", async () => {
    await q("insert into legado.mapa_cursos (marca, curso_wp_id, slug) values ('kiron', 999001, 'curso-ficticio')");
    await fails("insert into legado.mapa_cursos (marca, curso_wp_id, slug) values ('kiron', 999001, 'otro')");
    await fails("insert into legado.mapa_cursos (marca, curso_wp_id, slug) values ('otra', 999002, 'x')");
  });

  it("legado_hashes_por_email ignora mayúsculas y espacios del correo", async () => {
    await q("insert into legado.usuarios (marca, wp_id, email) values ('kiron', 999001, 'Persona.Ficticia@Ficticio.test')");
    await q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 999001, 'Persona.Ficticia@Ficticio.test', 'phpass', '$P$ficticio')");
    const rows = await q<{ wp_id: string }>("select wp_id from legado.legado_hashes_por_email('  persona.ficticia@ficticio.test ')");
    expect(rows.map((r) => Number(r.wp_id))).toEqual([999001]);
    await q("select legado.legado_marcar_migrado('kiron', 999001)");
    expect(await q("select * from legado.legado_hashes_por_email('persona.ficticia@ficticio.test')")).toEqual([]);
  });
});

describe("Espejo de Drizzle", () => {
  const tablas = (Object.values(schema) as unknown[]).filter((v): v is PgTable => typeof v === "object" && v !== null && Symbol.for("drizzle:IsDrizzleTable") in v);

  it("cada tabla y columna de src/db/schema.ts existe en el SQL con la misma nulabilidad", async () => {
    expect(tablas.length).toBeGreaterThanOrEqual(10);
    for (const tabla of tablas) {
      const cfg = getTableConfig(tabla);
      const esquema = cfg.schema ?? "public";
      const cols = await q<{ column_name: string; is_nullable: string }>(
        "select column_name, is_nullable from information_schema.columns where table_schema = $1 and table_name = $2",
        [esquema, cfg.name],
      );
      expect(cols.length, `${esquema}.${cfg.name} existe`).toBeGreaterThan(0);
      if (esquema === "auth") continue; // auth.users es de Supabase: solo se declara la llave.
      const sql = new Map(cols.map((c) => [c.column_name, c.is_nullable === "YES"]));
      expect([...sql.keys()].sort(), `${esquema}.${cfg.name}: columnas`).toEqual(cfg.columns.map((c) => c.name).sort());
      for (const c of cfg.columns) expect(sql.get(c.name), `${esquema}.${cfg.name}.${c.name}: nulabilidad`).toBe(!c.notNull);
    }
  });
});
