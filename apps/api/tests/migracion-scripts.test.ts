/* Scripts de migración (scripts/migracion): guarda, crear-cuentas contra las migraciones reales en PGlite con un
   Supabase Auth simulado, y la revisión previa de correos del importador. Solo datos ficticios (.test). */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { crearCuentas, ocupacionDe, pareceBot, repositorio, type AdminCrear } from "../../../scripts/migracion/crear-cuentas.mjs";
import { esCorreoDePrueba, GuardaError, REF_PRUEBAS, refDeDatabaseUrl, refDeSupabaseUrl, verificarCorreos, verificarProyecto } from "../../../scripts/migracion/guarda.mjs";
import { revisarExportacion, sinRepetidas } from "../../../scripts/migracion/importar-legado.mjs";
import { createTestDb, type TestDb } from "./db/pglite";

const OTRO_REF = "abcdefghijklmnopqrst";
const CLAVE = "clave-ficticia-no-es-real";
const pooler = (ref: string, rol = "postgres") => `postgresql://${rol}.${ref}:${CLAVE}@aws-0-us-east-1.pooler.supabase.com:6543/postgres`;
const directa = (ref: string) => `postgresql://postgres:${CLAVE}@db.${ref}.supabase.co:5432/postgres`;
const proyecto = (ref: string) => `https://${ref}.supabase.co`;

describe("guarda.mjs", () => {
  it("identifica el proyecto en SUPABASE_URL y en DATABASE_URL (pooler y conexión directa)", () => {
    expect(refDeSupabaseUrl(proyecto(REF_PRUEBAS))).toBe(REF_PRUEBAS);
    expect(refDeDatabaseUrl(pooler(REF_PRUEBAS, "kiron_api"))).toBe(REF_PRUEBAS);
    expect(refDeDatabaseUrl(directa(REF_PRUEBAS))).toBe(REF_PRUEBAS);
    for (const u of ["postgresql://postgres:x@localhost:5432/postgres", "https://ejemplo.test", "no es url"]) {
      expect(refDeDatabaseUrl(u), u).toBeNull();
      expect(refDeSupabaseUrl(u), u).toBeNull();
    }
  });

  it("por defecto solo el proyecto de pruebas, con DATABASE_URL y SUPABASE_URL del mismo proyecto", () => {
    expect(verificarProyecto({ databaseUrl: directa(REF_PRUEBAS), supabaseUrl: proyecto(REF_PRUEBAS) })).toEqual({ modo: "pruebas", ref: REF_PRUEBAS });
    expect(() => verificarProyecto({ databaseUrl: directa(OTRO_REF) })).toThrow(GuardaError);
    expect(() => verificarProyecto({ databaseUrl: directa(REF_PRUEBAS), supabaseUrl: proyecto(OTRO_REF) })).toThrow(/proyectos distintos/);
    expect(() => verificarProyecto({ databaseUrl: "postgresql://postgres:x@localhost:5432/postgres" })).toThrow(GuardaError);
    expect(() => verificarProyecto({})).toThrow(/Falta DATABASE_URL/);
    expect(() => verificarProyecto({ databaseUrl: directa(REF_PRUEBAS), supabaseUrl: null })).toThrow(/SUPABASE_URL/);
  });

  it("otro proyecto solo con --produccion=<ref> igual al de la conexión", () => {
    expect(verificarProyecto({ databaseUrl: directa(OTRO_REF), supabaseUrl: proyecto(OTRO_REF), produccion: OTRO_REF })).toEqual({ modo: "produccion", ref: OTRO_REF });
    expect(() => verificarProyecto({ databaseUrl: directa(OTRO_REF), produccion: REF_PRUEBAS })).toThrow(/no coincide/);
    expect(() => verificarProyecto({ databaseUrl: directa(OTRO_REF), produccion: "" })).toThrow(/no coincide/);
  });

  it("los mensajes nunca incluyen credenciales ni la cadena de conexión", () => {
    for (const o of [{ databaseUrl: directa(OTRO_REF) }, { databaseUrl: pooler(OTRO_REF), produccion: REF_PRUEBAS }, { databaseUrl: directa(REF_PRUEBAS), supabaseUrl: proyecto(OTRO_REF) }]) {
      try {
        verificarProyecto(o);
      } catch (e) {
        expect((e as Error).message).not.toContain(CLAVE);
        expect((e as Error).message).not.toContain("postgresql://");
      }
    }
  });

  it("correos: en pruebas todos .test (sin importar mayúsculas); el error da el conteo, no los correos", () => {
    expect(esCorreoDePrueba(" Persona@Ejemplo.TEST ")).toBe(true);
    expect(esCorreoDePrueba("persona@ejemplo.test.mx")).toBe(false);
    expect(() => verificarCorreos(["a@ejemplo.test", null, ""], "pruebas")).not.toThrow();
    let msg = "";
    try {
      verificarCorreos(["a@ejemplo.test", "real@dominio.mx", "otra@dominio.com"], "pruebas", "usuarios.csv");
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toMatch(/^2 correo\(s\) de usuarios.csv/);
    expect(msg).not.toContain("dominio");
    expect(() => verificarCorreos(["real@dominio.mx"], "produccion")).not.toThrow();
  });
});

/* ---------- crear-cuentas.mjs ---------- */

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(async () => t?.close());

const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await t.pg.query<T>(sql, params)).rows;
const db = () => repositorio(async (texto, params) => (await t.pg.query<Record<string, unknown>>(texto, params)).rows);

/* Supabase Auth simulado sobre auth.users de PGlite. fallas: correo -> errores que devuelve antes de crear. */
function authFalso(fallas: Record<string, Array<{ status: number; code: string }>> = {}) {
  const llamadas: Array<Parameters<AdminCrear["createUser"]>[0]> = [];
  const admin: AdminCrear = {
    async createUser(a) {
      llamadas.push(a);
      const f = fallas[a.email]?.shift();
      if (f) return { data: null, error: { ...f, message: `falla ficticia para ${a.email}` } };
      if ((await q("select 1 from auth.users where lower(email) = lower($1)", [a.email])).length) {
        return { data: null, error: { status: 422, code: "email_exists", message: "A user with this email address has already been registered" } };
      }
      const [r] = await q<{ id: string }>("insert into auth.users (email) values ($1) returning id", [a.email]);
      return { data: { user: { id: r!.id } }, error: null };
    },
  };
  return { admin, llamadas };
}

const usuario = (wpId: number, email: string, o: { nombre?: string; apellidos?: string; campos?: unknown; cuenta?: string | null; marca?: string } = {}) =>
  q("insert into legado.usuarios (marca, wp_id, email, nombre, apellidos, campos_registro, cuenta_id) values ($1, $2, $3, $4, $5, $6, $7)", [
    o.marca ?? "kiron",
    wpId,
    email,
    o.nombre ?? null,
    o.apellidos ?? null,
    o.campos === undefined ? null : JSON.stringify(o.campos),
    o.cuenta ?? null,
  ]);

let logs: string[];
const log = (...a: unknown[]) => logs.push(a.map(String).join(" "));
const correr = (o: Partial<Parameters<typeof crearCuentas>[0]> = {}) =>
  crearCuentas({ db: db(), admin: null, modo: "pruebas", concurrencia: 1, pausa: 0, log, logError: log, ...o });

beforeEach(async () => {
  logs = [];
  await t.pg.exec("delete from public.perfiles; delete from legado.anonimizaciones; delete from legado.usuarios; delete from auth.users;");
});
afterEach(() => {
  /* Ningún mensaje del script incluye correos. */
  for (const l of logs) expect(l).not.toMatch(/@/);
});

describe("crear-cuentas.mjs", () => {
  it("crea cuentas sin contraseña y sin user_metadata, enlaza correos con mayúsculas y da de alta perfiles con alta_perfil", async () => {
    await usuario(1, "ana@ejemplo.test", { nombre: "Ana", apellidos: "Ficticia López", campos: { ocupacion: "M.V.Z." } });
    await usuario(2, "Beto.Mayus@Ejemplo.TEST", { nombre: "Beto" });
    const [ya] = await q<{ id: string }>("insert into auth.users (email) values ('beto.mayus@ejemplo.test') returning id");
    await usuario(3, "carla@ejemplo.test", { campos: { ocupacion: "Estudiante" } });
    const { admin, llamadas } = authFalso();

    const r = await correr({ admin, claveOcupacion: "ocupacion" });
    expect(r).toMatchObject({ creadas: 2, enlazadas: 1, errores: 0 });
    expect(r.perfiles).toMatchObject({ creado: 3 });

    /* Beto ya tenía cuenta (en minúsculas): se enlaza, no se crea otra. */
    expect(llamadas.map((l) => l.email).sort()).toEqual(["ana@ejemplo.test", "carla@ejemplo.test"]);
    for (const l of llamadas) {
      expect(l).toEqual({ email: l.email, email_confirm: true, app_metadata: { origen: "wordpress", marca_origen: "kiron" } });
      expect(l).not.toHaveProperty("password");
      expect(l).not.toHaveProperty("user_metadata");
    }
    expect((await q<{ cuenta_id: string }>("select cuenta_id from legado.usuarios where wp_id = 2"))[0]!.cuenta_id).toBe(ya!.id);

    const perfiles = await q("select u.wp_id::int as wp, p.nombre, p.nivel, p.ocupacion_original, p.perfil_completo, p.rol from public.perfiles p join legado.usuarios u on u.cuenta_id = p.cuenta_id order by 1");
    expect(perfiles).toEqual([
      { wp: 1, nombre: "Ana Ficticia López", nivel: "medico_veterinario", ocupacion_original: "M.V.Z.", perfil_completo: false, rol: "mvz" },
      { wp: 2, nombre: "Beto", nivel: "sin_dato", ocupacion_original: null, perfil_completo: false, rol: "mvz" },
      { wp: 3, nombre: null, nivel: "estudiante", ocupacion_original: "Estudiante", perfil_completo: false, rol: "mvz" },
    ]);
  });

  it("no crea cuenta a registros de bots sin actividad ni correo .mx; --incluir-bots los crea", async () => {
    await usuario(1, "bot1@ejemplo.test", { nombre: "ViD8sGeRFL", apellidos: "FFMt7en9ds8RtFgmq" });
    await usuario(2, "bot2@ejemplo.test", { nombre: "auBHAbvVwKW1F", apellidos: "dQFbIdzf2lEX" });
    await usuario(3, "real@ejemplo.test", { nombre: "Christopher", apellidos: "Montgomery" });
    /* Parece bot pero tiene una inscripción: se conserva. */
    await usuario(4, "bot.activo@ejemplo.test", { nombre: "qxX9auqLSMHwGRhdf6o", apellidos: "FIQ144JiKzokRysz1c" });
    await q("insert into legado.inscripciones (marca, wp_id, usuario_wp_id, curso_wp_id) values ('kiron', 1, 4, 10)");
    const { admin, llamadas } = authFalso();
    const r = await correr({ admin });
    expect(r).toMatchObject({ bots: 2, creadas: 2, errores: 0 });
    expect(llamadas.map((l) => l.email).sort()).toEqual(["bot.activo@ejemplo.test", "real@ejemplo.test"]);
    expect(logs.join("\n")).toMatch(/Se omiten 2 registro\(s\) de bots/);
    const otra = authFalso();
    expect(await correr({ admin: otra.admin, incluirBots: true })).toMatchObject({ bots: 0, creadas: 2 });
  });

  it("pareceBot: cadenas al azar sí; nombres reales largos, con espacios o acentos no", () => {
    expect(pareceBot("ViD8sGeRFL", "FFMt7en9ds8RtFgmq")).toBe(true);
    expect(pareceBot("Christopher", "Montgomery")).toBe(false);
    expect(pareceBot("McDonaldson", "VanDerBerg")).toBe(false);
    expect(pareceBot("ViD8sGeRFL", "Hernández")).toBe(false);
    expect(pareceBot("ViD8sGeRFL", null)).toBe(false);
  });

  it("es idempotente: la segunda corrida no encuentra pendientes ni llama a Supabase Auth", async () => {
    await usuario(1, "ana@ejemplo.test", { nombre: "Ana" });
    await correr({ admin: authFalso().admin });
    const segunda = authFalso();
    const r = await correr({ admin: segunda.admin });
    expect(r).toMatchObject({ creadas: 0, enlazadas: 0, errores: 0 });
    expect(segunda.llamadas).toEqual([]);
    expect(await q("select count(*)::int as n from auth.users")).toEqual([{ n: 1 }]);
    expect(await q("select count(*)::int as n from public.perfiles")).toEqual([{ n: 1 }]);
  });

  it("retoma una corrida cortada: cuenta enlazada sin perfil -> solo da de alta el perfil", async () => {
    const [c] = await q<{ id: string }>("insert into auth.users (email) values ('ana@ejemplo.test') returning id");
    await usuario(1, "ana@ejemplo.test", { nombre: "Ana", cuenta: c!.id });
    const { admin, llamadas } = authFalso();
    const r = await correr({ admin });
    expect(llamadas).toEqual([]);
    expect(r.perfiles).toMatchObject({ creado: 1 });
  });

  it("omite a las personas anonimizadas (H-024) y respeta --limite", async () => {
    for (let i = 1; i <= 4; i++) await usuario(i, `persona${i}@ejemplo.test`);
    await q("insert into legado.anonimizaciones (marca, wp_id) values ('kiron', 1)");
    const { admin, llamadas } = authFalso();
    const r = await correr({ admin, limite: 2 });
    expect(r.creadas).toBe(2);
    expect(llamadas.map((l) => l.email)).toEqual(["persona2@ejemplo.test", "persona3@ejemplo.test"]);
    expect((await q("select cuenta_id from legado.usuarios where wp_id = 1"))[0]).toEqual({ cuenta_id: null });
  });

  it("--simular no escribe nada (ni Auth, ni legado, ni perfiles) y no necesita cliente de Auth", async () => {
    await usuario(1, "ana@ejemplo.test");
    await usuario(2, "beto@ejemplo.test");
    await q("insert into auth.users (email) values ('beto@ejemplo.test')");
    const r = await correr({ simular: true });
    expect(r).toMatchObject({ creadas: 1, enlazadas: 1, errores: 0 });
    expect(await q("select count(*)::int as n from legado.usuarios where cuenta_id is not null")).toEqual([{ n: 0 }]);
    expect(await q("select count(*)::int as n from public.perfiles")).toEqual([{ n: 0 }]);
    expect(await q("select count(*)::int as n from auth.users")).toEqual([{ n: 1 }]);
    expect(logs.join("\n")).toMatch(/Simulación/);
  });

  it("guarda: un solo correo que no es .test detiene todo antes de escribir; en producción sí corre", async () => {
    await usuario(1, "ana@ejemplo.test");
    await usuario(2, "persona.real@dominio.mx");
    const { admin, llamadas } = authFalso();
    await expect(correr({ admin })).rejects.toThrow(/1 correo\(s\) de legado.usuarios no terminan en .test/);
    expect(llamadas).toEqual([]);
    expect(await q("select count(*)::int as n from legado.usuarios where cuenta_id is not null")).toEqual([{ n: 0 }]);
    const r = await correr({ admin, modo: "produccion" });
    expect(r.creadas).toBe(2);
  });

  it("reintenta 429 y 5xx; un error permanente se cuenta con su wp_id y código, sin el correo", async () => {
    await usuario(1, "ana@ejemplo.test");
    await usuario(2, "beto@ejemplo.test");
    const { admin, llamadas } = authFalso({
      "ana@ejemplo.test": [{ status: 503, code: "unexpected_failure" }, { status: 429, code: "over_request_rate_limit" }],
      "beto@ejemplo.test": [{ status: 400, code: "email_address_invalid" }],
    });
    const r = await correr({ admin });
    expect(r).toMatchObject({ creadas: 1, errores: 1 });
    expect(llamadas.filter((l) => l.email === "ana@ejemplo.test")).toHaveLength(3);
    expect(logs.some((l) => l.includes("wp_id 2: código email_address_invalid"))).toBe(true);
  });

  it("rechaza marcas desconocidas y la ejecución real sin cliente de Auth", async () => {
    await expect(correr({ marca: "otra", admin: authFalso().admin })).rejects.toThrow(GuardaError);
    await expect(correr({ admin: null })).rejects.toThrow(/cliente de Supabase Auth/);
  });

  it("ocupacionDe: solo texto de la clave indicada", () => {
    expect(ocupacionDe({ ocupacion: " MVZ " }, "ocupacion")).toBe(" MVZ ");
    expect(ocupacionDe({ ocupacion: "MVZ" }, null)).toBeNull();
    expect(ocupacionDe({ ocupacion: 5 }, "ocupacion")).toBeNull();
    expect(ocupacionDe({ ocupacion: "  " }, "ocupacion")).toBeNull();
    expect(ocupacionDe(["MVZ"], "0")).toBeNull();
    expect(ocupacionDe(null, "ocupacion")).toBeNull();
  });
});

/* ---------- importar-legado.mjs: revisión previa ---------- */

describe("importar-legado.mjs: revisión de la exportación antes de cargar", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "kiron-export-ficticia-"));
    mkdirSync(join(dir, "privado"));
    writeFileSync(join(dir, "conteos.csv"), "entidad,total_en_wordpress,filas_exportadas\nusuarios,2,2\n");
    writeFileSync(join(dir, "usuarios.csv"), "wp_id,email\n1,ana@ejemplo.test\n2,Beto@Ejemplo.TEST\n");
    writeFileSync(join(dir, "privado", "password_legado.csv"), "wp_id,email,formato,hash\n1,ana@ejemplo.test,phpass,$P$ficticio\n");
    writeFileSync(join(dir, "registros_webinar.csv"), "wp_id,email\n10,\n11,carla@ejemplo.test\n");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("acepta una exportación ficticia (.test)", async () => {
    await expect(revisarExportacion(dir, "pruebas")).resolves.toBeUndefined();
  });

  it("en pruebas rechaza cualquier correo real, en cualquiera de los tres archivos, sin mostrarlo", async () => {
    writeFileSync(join(dir, "registros_webinar.csv"), "wp_id,email\n10,persona.real@dominio.mx\n");
    const e = await revisarExportacion(dir, "pruebas").catch((x: Error) => x);
    expect(e).toBeInstanceOf(GuardaError);
    expect((e as Error).message).toMatch(/registros_webinar.csv/);
    expect((e as Error).message).not.toContain("dominio");
    await expect(revisarExportacion(dir, "produccion")).resolves.toBeUndefined();
  });

  it("rechaza una carpeta que no es exportación", async () => {
    rmSync(join(dir, "conteos.csv"));
    await expect(revisarExportacion(dir, "pruebas")).rejects.toThrow(/conteos.csv/);
  });
});

describe("importar-legado.mjs: llaves repetidas en un lote", () => {
  it("deja una fila por llave, la última (redirecciones.csv trae /mi-cuenta/ como página y como ruta de cuenta)", () => {
    const filas = [
      { marca: "kiron", ruta_actual: "/mi-cuenta/", tipo: "page", destino_sugerido: null },
      { marca: "kiron", ruta_actual: "/otra/", tipo: "page", destino_sugerido: null },
      { marca: "kiron", ruta_actual: "/mi-cuenta/", tipo: "cuenta", destino_sugerido: "/es/panel" },
    ];
    expect(sinRepetidas(filas, ["marca", "ruta_actual"])).toEqual([filas[2], filas[1]]);
    expect(sinRepetidas(filas, ["marca", "tipo"])).toHaveLength(2);
  });
});

