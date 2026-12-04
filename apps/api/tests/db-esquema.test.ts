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
  it("se aplican en orden: catálogo, marcas, legado, perfiles, rol de la API, endurecimiento", () => {
    expect(migrationFiles()).toEqual([
      "20261201000000_catalogo.sql",
      "20261202000000_marcas.sql",
      "20261202000100_migracion_legado.sql",
      "20261202000200_perfiles_auth.sql",
      "20261202000300_rol_kiron_api.sql",
      "20261204000000_endurecer_etapa_1.sql",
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

  it("las únicas políticas son de lectura para kiron_api, sobre catálogo y marcas", async () => {
    const pol = await q<{ tablename: string; cmd: string; roles: string }>(
      "select tablename, cmd, roles::text as roles from pg_policies where schemaname in ('public', 'legado') order by tablename",
    );
    expect(pol.map((p) => p.tablename)).toEqual(["categorias", "marcas", "paises", "productos", "representantes", "videos", "zonas_representacion"]);
    for (const p of pol) {
      expect(p.cmd, p.tablename).toBe("SELECT");
      expect(p.roles, p.tablename).toBe("{kiron_api}");
    }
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

  it("anon y authenticated no tienen ningún permiso sobre tablas ni secuencias de public (aunque Supabase los dé por defecto)", async () => {
    const abiertos = await q<{ obj: string }>(
      `select r.rolname || ' en ' || n.nspname || '.' || c.relname as obj
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
         cross join (values ('anon'), ('authenticated')) as r(rolname)
        where n.nspname = 'public' and c.relkind in ('r', 'S')
          and (has_table_privilege(r.rolname, c.oid, 'select,insert,update,delete,truncate,references,trigger')
               or (c.relkind = 'S' and has_sequence_privilege(r.rolname, c.oid, 'usage,select,update')))`,
    );
    expect(abiertos).toEqual([]);
  });

  it("las tablas nuevas de public nacen cerradas para anon y authenticated", async () => {
    await q("create table public.tabla_ficticia (id int)");
    try {
      for (const rol of ["anon", "authenticated"]) {
        const [r] = await q<{ ok: boolean }>("select has_table_privilege($1, 'public.tabla_ficticia', 'select,insert,update,delete,truncate') as ok", [rol]);
        expect(r!.ok, rol).toBe(false);
      }
    } finally {
      await q("drop table public.tabla_ficticia");
    }
  });

  it("las funciones de contraseñas de WordPress viven en legado, no en public", async () => {
    const fns = await q<{ f: string }>(
      "select n.nspname || '.' || p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'legado_%' order by 1",
    );
    expect(fns.map((r) => r.f)).toEqual(["legado.legado_hashes_por_email", "legado.legado_marcar_migrado"]);
  });

  it("las funciones de contraseñas de WordPress solo las ejecuta service_role", async () => {
    for (const fn of ["legado.legado_hashes_por_email(text)", "legado.legado_marcar_migrado(text, bigint)"]) {
      for (const rol of ["anon", "authenticated", "kiron_api"]) {
        const [r] = await q<{ ok: boolean }>(`select has_function_privilege($1, $2, 'execute') as ok`, [rol, fn]);
        expect(r!.ok, `${rol} en ${fn}`).toBe(false);
      }
      const [r] = await q<{ ok: boolean }>(`select has_function_privilege('service_role', $1, 'execute') as ok`, [fn]);
      expect(r!.ok).toBe(true);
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

  it("solo lee catálogo y marcas; no escribe nada", async () => {
    for (const tabla of ["marcas", "categorias", "productos", "paises", "zonas_representacion", "representantes", "videos"]) {
      const [r] = await q<{ sel: boolean; esc: boolean }>(
        "select has_table_privilege('kiron_api', $1, 'select') as sel, has_table_privilege('kiron_api', $1, 'insert,update,delete,truncate') as esc",
        [`public.${tabla}`],
      );
      expect(r, tabla).toEqual({ sel: true, esc: false });
    }
  });

  it("en la Etapa 1 no toca perfiles, intentos de login ni el esquema legado", async () => {
    for (const tabla of ["public.perfiles", "public.intentos_login"]) {
      const [r] = await q<{ ok: boolean }>("select has_table_privilege('kiron_api', $1, 'select,insert,update,delete') as ok", [tabla]);
      expect(r!.ok, tabla).toBe(false);
    }
    const [s] = await q<{ ok: boolean }>("select has_schema_privilege('kiron_api', 'legado', 'usage') as ok");
    expect(s!.ok).toBe(false);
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

describe("actualizado_en", () => {
  it("se actualiza sola al modificar productos y perfiles", async () => {
    await q("insert into public.categorias (nombre) values ('Categoría ficticia')");
    await q(
      `insert into public.productos (slug, nombre, categoria, imagen, actualizado_en)
       values ('producto-ficticio', 'Producto ficticio', 'Categoría ficticia', 'x.png', '2000-01-01')`,
    );
    await q("update public.productos set nombre = 'Producto ficticio 2' where slug = 'producto-ficticio'");
    const [p] = await q<{ reciente: boolean }>("select actualizado_en > '2000-01-02' as reciente from public.productos where slug = 'producto-ficticio'");
    expect(p!.reciente).toBe(true);

    const id = await fakeAccount(t.pg, 6);
    await q("insert into public.perfiles (cuenta_id, marca, actualizado_en) values ($1, 'kiron', '2000-01-01')", [id]);
    await q("update public.perfiles set nombre = 'Persona ficticia' where cuenta_id = $1", [id]);
    const [f] = await q<{ reciente: boolean }>("select actualizado_en > '2000-01-02' as reciente from public.perfiles where cuenta_id = $1", [id]);
    expect(f!.reciente).toBe(true);
  });

  it("anon y authenticated no pueden ejecutar la función del trigger", async () => {
    for (const rol of ["anon", "authenticated"]) {
      const [r] = await q<{ ok: boolean }>("select has_function_privilege($1, 'public.set_actualizado_en()', 'execute') as ok", [rol]);
      expect(r!.ok, rol).toBe(false);
    }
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
