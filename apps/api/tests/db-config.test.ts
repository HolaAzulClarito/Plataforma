/* Configuración: variables de entorno, cliente de Postgres y cliente de administración de Supabase.
   No abre conexiones reales: valida opciones y comportamiento sin configuración. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "../src/env";
import { connectionOptions, getDb, hasDatabase, setDbForTests, withDb } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { adminClientOptions, getSupabaseAdmin, hasSupabaseAdmin } from "../src/lib/supabase-admin";

afterEach(() => setDbForTests(undefined));

const URL_FICTICIA = "postgresql://postgres.ficticio:no-es-real@aws-0-us-east-1.pooler.supabase.com:6543/postgres";
const LLAVE_FICTICIA = "llave-ficticia-de-prueba-no-es-real";
/* NODE_ENV es obligatoria; estas pruebas validan las demás variables. En desarrollo: fuera de él, el modo demo no
   acepta base remota ni la llave service_role (env-guarda.test.ts). */
const BASE = { NODE_ENV: "development" };

describe("Variables de entorno", () => {
  it("valores por defecto: modo demo, marca kirón y sin base de datos", () => {
    const e = parseEnv(BASE);
    expect(e.AUTH_MODE).toBe("demo");
    expect(e.MARCA).toBe("kiron");
    expect(e.DATABASE_URL).toBeUndefined();
    expect(e.SUPABASE_URL).toBeUndefined();
    expect(e.PORT).toBe(8787);
  });

  it("una variable vacía (Render, Vercel) cuenta como no definida", () => {
    const e = parseEnv({ ...BASE, DATABASE_URL: "", SUPABASE_URL: " ", SUPABASE_SERVICE_ROLE_KEY: "", HOST: "" });
    expect(e.DATABASE_URL).toBeUndefined();
    expect(e.HOST).toBeUndefined();
  });

  it("acepta la cadena del pooler y rechaza otros esquemas", () => {
    expect(parseEnv({ ...BASE, DATABASE_URL: URL_FICTICIA }).DATABASE_URL).toBe(URL_FICTICIA);
    expect(() => parseEnv({ ...BASE, DATABASE_URL: "mysql://u:p@h/db" })).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ ...BASE, DATABASE_URL: "no es url" })).toThrow(/DATABASE_URL/);
  });

  it("el error nombra la variable, nunca su valor", () => {
    try {
      parseEnv({ ...BASE, DATABASE_URL: "mysql://usuario:secreto-ficticio@h/db" });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toContain("DATABASE_URL");
      expect((e as Error).message).not.toContain("secreto-ficticio");
    }
  });

  it("SUPABASE_URL y la llave service_role van juntas", () => {
    expect(() => parseEnv({ ...BASE, SUPABASE_URL: "https://ficticio.supabase.co" })).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
    expect(() => parseEnv({ ...BASE, SUPABASE_SERVICE_ROLE_KEY: LLAVE_FICTICIA })).toThrow(/SUPABASE_URL/);
    expect(parseEnv({ ...BASE, SUPABASE_URL: "https://ficticio.supabase.co", SUPABASE_SERVICE_ROLE_KEY: LLAVE_FICTICIA }).SUPABASE_URL).toBe("https://ficticio.supabase.co");
    expect(() => parseEnv({ ...BASE, SUPABASE_URL: "http://ficticio.supabase.co", SUPABASE_SERVICE_ROLE_KEY: LLAVE_FICTICIA })).toThrow(/https/);
  });

  it("AUTH_MODE solo acepta demo y supabase", () => {
    expect(() => parseEnv({ ...BASE, AUTH_MODE: "otro" })).toThrow(/AUTH_MODE/);
  });

  it("LOGIN_HMAC_SECRET es opcional (vacía = sin definir), pide 32 caracteres y el error no muestra el valor", () => {
    expect(parseEnv({ ...BASE }).LOGIN_HMAC_SECRET).toBeUndefined();
    expect(parseEnv({ ...BASE, LOGIN_HMAC_SECRET: "" }).LOGIN_HMAC_SECRET).toBeUndefined();
    const valido = "secreto-ficticio-de-pruebas-0123456789";
    expect(parseEnv({ ...BASE, LOGIN_HMAC_SECRET: valido }).LOGIN_HMAC_SECRET).toBe(valido);
    expect(() => parseEnv({ ...BASE, LOGIN_HMAC_SECRET: "corto-ficticio" })).toThrow(/LOGIN_HMAC_SECRET/);
    expect(() => parseEnv({ ...BASE, LOGIN_HMAC_SECRET: "corto-ficticio" })).not.toThrow(/corto-ficticio/);
  });

  it("MARCA solo acepta las tres marcas", () => {
    expect(parseEnv({ ...BASE, MARCA: "petspharma" }).MARCA).toBe("petspharma");
    expect(() => parseEnv({ ...BASE, MARCA: "otra" })).toThrow(/MARCA/);
  });
});

describe("Cliente de Postgres", () => {
  it("sin DATABASE_URL no hay base de datos y getDb falla sin conectar", () => {
    expect(hasDatabase()).toBe(false);
    expect(() => getDb()).toThrow(/Sin base de datos/);
  });

  it("opciones compatibles con el pooler de Supabase en modo transacción", () => {
    const o = connectionOptions();
    expect(o.prepare).toBe(false);
    expect(o.max).toBeLessThanOrEqual(5);
    expect(o.ssl).toBe("require");
    expect(o.connect_timeout).toBeGreaterThan(0);
  });

  it("withDb convierte cualquier falla en 503 y registra solo el código", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    setDbForTests({} as never);
    const err = await withDb(async () => {
      throw Object.assign(new Error("conexión a db.ficticio.supabase.co rechazada"), { code: "ECONNREFUSED" });
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(503);
    expect((err as HttpError).message).not.toContain("ficticio");
    expect(log.mock.calls.flat().join(" ")).toBe("[db] consulta fallida (código ECONNREFUSED: conexión rechazada; revisa host y puerto de DATABASE_URL)");
    log.mockRestore();
  });

  it("withDb deja pasar los errores de negocio (404, 409)", async () => {
    setDbForTests({} as never);
    const err = await withDb(async () => {
      throw new HttpError(404, "Producto no encontrado");
    }).catch((e: unknown) => e);
    expect((err as HttpError).status).toBe(404);
  });
});

describe("Cliente de administración de Supabase", () => {
  it("sin configuración no se crea", () => {
    expect(hasSupabaseAdmin()).toBe(false);
    expect(getSupabaseAdmin()).toBeNull();
  });

  it("no guarda ni refresca sesión", () => {
    expect(adminClientOptions.auth).toEqual({ autoRefreshToken: false, persistSession: false, detectSessionInUrl: false });
  });
});
