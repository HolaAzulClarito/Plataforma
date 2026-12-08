/* Visibilidad del 503: el registro lleva el código real (también el que Drizzle guarda en `cause`) y una pista fija,
   nunca el mensaje del driver ni de Supabase. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { codigoError, registrarFallaAuth, registrarFallaDb } from "../src/lib/diagnostico";
import { setDbForTests, withDb } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { crearAuthSupabase } from "../src/modules/auth/service";

afterEach(() => {
  vi.restoreAllMocks();
  setDbForTests(undefined);
});

const errorPg = (code: string) => Object.assign(new Error("password authentication failed for user \"kiron_api.ficticio\" en host-ficticio"), { code });
const capturar = () => vi.spyOn(console, "error").mockImplementation(() => {});
const lineas = (log: ReturnType<typeof capturar>) => log.mock.calls.map((a) => a.map(String).join(" "));

describe("codigoError", () => {
  it("lee el código directo, el de cause (DrizzleQueryError) o el estado HTTP", () => {
    expect(codigoError(errorPg("28P01"))).toBe("28P01");
    expect(codigoError(new DrizzleQueryError("select 1", [], errorPg("42501")))).toBe("42501");
    expect(codigoError({ status: 401 })).toBe("401");
    expect(codigoError({ status: 400, code: "invalid_credentials" })).toBe("invalid_credentials");
  });

  it("desconocido si no hay código o si no tiene forma segura", () => {
    expect(codigoError(new Error("x"))).toBe("desconocido");
    expect(codigoError(null)).toBe("desconocido");
    expect(codigoError({ code: "con espacios y datos@ficticio.test" })).toBe("desconocido");
  });
});

describe("registros", () => {
  it("withDb con DrizzleQueryError: 503 genérico y el registro lleva el código de cause con su pista, sin el mensaje", async () => {
    const log = capturar();
    setDbForTests({} as never);
    const err = await withDb(async () => {
      throw new DrizzleQueryError("select * from public.intentos_login where correo_hash = $1", ["hash-ficticio"], errorPg("28P01"));
    }).catch((e: unknown) => e);
    expect((err as HttpError).status).toBe(503);
    const [linea] = lineas(log);
    expect(linea).toBe("[db] consulta fallida (código 28P01: usuario o contraseña de DATABASE_URL rechazados)");
    expect(linea).not.toMatch(/ficticio|intentos_login|hash/);
  });

  it("código sin pista conocida: solo el código", () => {
    const log = capturar();
    registrarFallaDb(errorPg("40001"));
    expect(lineas(log)).toEqual(["[db] consulta fallida (código 40001)"]);
  });

  it("Supabase con llave inválida (401 sin código): pista de la llave", () => {
    const log = capturar();
    registrarFallaAuth("inicio de sesión no disponible", { status: 401 });
    expect(lineas(log)[0]).toMatch(/^\[auth\] inicio de sesión no disponible \(código 401: llave rechazada; .*SUPABASE_SERVICE_ROLE_KEY/);
  });

  it("login con llave rechazada: 503 y registra el código, sin correo ni contraseña", async () => {
    const log = capturar();
    const auth = crearAuthSupabase(
      () => ({
        signInWithPassword: async () => ({ data: { user: null, session: null }, error: { status: 401 } }),
        resetPasswordForEmail: async () => ({ error: null }),
        verifyOtp: async () => ({ data: { user: null, session: null }, error: null }),
        signUp: async () => ({ data: { user: null, session: null }, error: null }),
      }),
      () => ({ signOut: async () => ({ error: null }), updateUserById: async () => ({ error: null }) }),
    );
    const err = await auth.iniciar("mvz1@ficticio.test", "Clave-Ficticia-1").catch((e: unknown) => e);
    expect((err as HttpError).status).toBe(503);
    const texto = lineas(log).join("\n");
    expect(texto).toContain("[auth] inicio de sesión no disponible (código 401: llave rechazada");
    expect(texto).not.toMatch(/mvz1|Clave-Ficticia/);
  });

  it("login con red caída (excepción): 503 y registra el código", async () => {
    const log = capturar();
    const auth = crearAuthSupabase(
      () => ({
        signInWithPassword: async () => {
          throw Object.assign(new Error("fetch failed a ficticio.supabase.co"), { cause: { code: "ENOTFOUND" } });
        },
        resetPasswordForEmail: async () => ({ error: null }),
        verifyOtp: async () => ({ data: { user: null, session: null }, error: null }),
        signUp: async () => ({ data: { user: null, session: null }, error: null }),
      }),
      () => ({ signOut: async () => ({ error: null }), updateUserById: async () => ({ error: null }) }),
    );
    expect(((await auth.iniciar("mvz1@ficticio.test", "x").catch((e: unknown) => e)) as HttpError).status).toBe(503);
    expect(lineas(log)).toEqual(["[auth] inicio de sesión no disponible (código ENOTFOUND)"]);
  });
});
