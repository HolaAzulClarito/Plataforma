/* Guarda de seguridad al arrancar: NODE_ENV obligatoria, sin modo demo en producción y /api/demo/reset solo en desarrollo.
   Solo valores ficticios; no abre conexiones. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { demoResetHabilitado, esBaseLocal, parseEnv, urlWeb } from "../src/env";
import { demoReset } from "../src/modules/demo/routes";
import { app } from "../src/app";

const REMOTA = "postgresql://kiron_api.ficticio:no-es-real@aws-0-us-east-1.pooler.supabase.com:6543/postgres";
const LOCAL = "postgresql://postgres:no-es-real@localhost:5432/postgres";

const falla = (source: Record<string, string | undefined>): string => {
  try {
    parseEnv(source);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("se esperaba que la configuración se rechazara");
};

describe("NODE_ENV obligatoria", () => {
  it("sin NODE_ENV (o vacía) la API no arranca", () => {
    expect(falla({})).toMatch(/NODE_ENV: Obligatoria: development, test o production/);
    expect(falla({ NODE_ENV: "" })).toMatch(/NODE_ENV/);
  });

  it("rechaza valores fuera de la lista, sin repetir el valor recibido", () => {
    const m = falla({ NODE_ENV: "staging-ficticio" });
    expect(m).toMatch(/NODE_ENV/);
    expect(m).not.toContain("staging-ficticio");
  });

  it("arranca con development, test o production (esta última, fuera del modo demo, se prueba abajo)", () => {
    expect(parseEnv({ NODE_ENV: "development" }).NODE_ENV).toBe("development");
    expect(parseEnv({ NODE_ENV: "test" }).NODE_ENV).toBe("test");
  });

  it("las pruebas corren con NODE_ENV=test explícito (vitest.config.ts)", () => {
    expect(process.env.NODE_ENV).toBe("test");
  });

  it("npm run dev y npm start (local) cargan NODE_ENV=development de config/desarrollo.env", () => {
    const api = join(dirname(fileURLToPath(import.meta.url)), "..");
    const scripts = (JSON.parse(readFileSync(join(api, "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts;
    for (const s of ["dev", "start"]) expect(scripts[s], s).toContain("--env-file=config/desarrollo.env --env-file-if-exists=.env");
    const archivo = readFileSync(join(api, "config", "desarrollo.env"), "utf8");
    expect(archivo).toMatch(/^NODE_ENV=development$/m);
    /* Solo variables no secretas. */
    expect(archivo.split("\n").filter((l) => l && !l.startsWith("#"))).toEqual(["NODE_ENV=development"]);
  });
});

describe("Sin modo demo en producción", () => {
  it("NODE_ENV=production con AUTH_MODE=demo explícito no arranca", () => {
    expect(falla({ NODE_ENV: "production", AUTH_MODE: "demo" })).toMatch(/AUTH_MODE=demo no se permite con NODE_ENV=production/);
  });

  it("tampoco con AUTH_MODE sin definir: el valor por defecto es demo", () => {
    expect(falla({ NODE_ENV: "production" })).toMatch(/AUTH_MODE=demo no se permite/);
    expect(falla({ NODE_ENV: "production", AUTH_MODE: "" })).toMatch(/AUTH_MODE/); // vacía: valor inválido
  });

  it("con una base remota además lo señala en DATABASE_URL, sin mostrar la cadena", () => {
    const m = falla({ NODE_ENV: "production", DATABASE_URL: REMOTA });
    expect(m).toMatch(/DATABASE_URL: Base remota con AUTH_MODE=demo en producción/);
    expect(m).not.toContain("no-es-real");
    expect(m).not.toContain("pooler.supabase.com");
  });

  it("con una base local en producción sigue bloqueado por el modo demo, sin el aviso de base remota", () => {
    const m = falla({ NODE_ENV: "production", DATABASE_URL: LOCAL });
    expect(m).toMatch(/AUTH_MODE=demo no se permite/);
    expect(m).not.toMatch(/Base remota/);
  });

  it("producción con AUTH_MODE=supabase arranca si tiene todo lo del login real", () => {
    const completo = {
      NODE_ENV: "production",
      AUTH_MODE: "supabase",
      DATABASE_URL: REMOTA,
      SUPABASE_URL: "https://ficticio.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "llave-ficticia-de-prueba-no-es-real",
      LOGIN_HMAC_SECRET: "secreto-ficticio-de-pruebas-0123456789",
    };
    expect(parseEnv(completo).AUTH_MODE).toBe("supabase");
    expect(falla({ NODE_ENV: "production", AUTH_MODE: "supabase" })).toMatch(/LOGIN_HMAC_SECRET: Obligatoria con AUTH_MODE=supabase/);
  });

  it("desarrollo y pruebas con modo demo sí arrancan con base local; la remota solo en desarrollo", () => {
    for (const NODE_ENV of ["development", "test"]) {
      expect(parseEnv({ NODE_ENV, AUTH_MODE: "demo" }).AUTH_MODE).toBe("demo");
      expect(parseEnv({ NODE_ENV, DATABASE_URL: LOCAL }).DATABASE_URL).toBe(LOCAL);
    }
    expect(parseEnv({ NODE_ENV: "development", DATABASE_URL: REMOTA }).DATABASE_URL).toBe(REMOTA);
  });

  it("NODE_ENV=test (Render) con modo demo rechaza la base remota y la llave service_role", () => {
    expect(falla({ NODE_ENV: "test", DATABASE_URL: REMOTA })).toMatch(/DATABASE_URL: Base remota con AUTH_MODE=demo fuera de desarrollo/);
    const m = falla({ NODE_ENV: "test", SUPABASE_URL: "https://ficticio.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "llave-ficticia-de-prueba-no-es-real" });
    expect(m).toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
    expect(m).not.toContain("llave-ficticia");
  });

  it("reconoce como local solo localhost, 127.0.0.1 y ::1", () => {
    expect(esBaseLocal(LOCAL)).toBe(true);
    expect(esBaseLocal("postgresql://u:p@127.0.0.1:5432/db")).toBe(true);
    expect(esBaseLocal("postgresql://u:p@[::1]:5432/db")).toBe(true);
    expect(esBaseLocal(REMOTA)).toBe(false);
    expect(esBaseLocal("postgresql://u:p@localhost.ficticio.test:5432/db")).toBe(false);
    expect(esBaseLocal("postgresql://u:p@1270001.ficticio.test:5432/db")).toBe(false);
  });
});

describe("/api/demo/reset solo en desarrollo con modo demo", () => {
  const montar = (e: Parameters<typeof demoReset>[0]) => new Hono().route("/api", demoReset(e));

  it("habilitado únicamente con NODE_ENV=development y AUTH_MODE=demo", () => {
    expect(demoResetHabilitado({ NODE_ENV: "development", AUTH_MODE: "demo" })).toBe(true);
    expect(demoResetHabilitado({ NODE_ENV: "test", AUTH_MODE: "demo" })).toBe(false);
    expect(demoResetHabilitado({ NODE_ENV: "production", AUTH_MODE: "demo" })).toBe(false);
    expect(demoResetHabilitado({ NODE_ENV: "development", AUTH_MODE: "supabase" })).toBe(false);
  });

  it("en desarrollo con modo demo la ruta existe y responde 200", async () => {
    const r = await montar({ NODE_ENV: "development", AUTH_MODE: "demo" }).request("/api/demo/reset", { method: "POST" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
  });

  it("en pruebas, producción o con sesión real la ruta no se registra (404)", async () => {
    for (const e of [
      { NODE_ENV: "test", AUTH_MODE: "demo" },
      { NODE_ENV: "production", AUTH_MODE: "demo" },
      { NODE_ENV: "development", AUTH_MODE: "supabase" },
    ] as const) {
      const r = await montar(e).request("/api/demo/reset", { method: "POST" });
      expect(r.status, `${e.NODE_ENV}/${e.AUTH_MODE}`).toBe(404);
    }
  });

  it("la app de la API (NODE_ENV=test) no expone el reset", async () => {
    const r = await app.request("/api/demo/reset", { method: "POST" });
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: "No encontrado" });
  });
});

describe("WEB_URL: regreso del correo de recuperación", () => {
  it("usa WEB_URL sin barra final; sin ella, el primer origen permitido sin comodín", () => {
    expect(urlWeb(parseEnv({ NODE_ENV: "test", WEB_URL: "https://kiron.ficticio.test/" }))).toBe("https://kiron.ficticio.test");
    expect(urlWeb(parseEnv({ NODE_ENV: "test", ALLOWED_ORIGINS: "https://*.ficticio.test,https://web.ficticio.test" }))).toBe("https://web.ficticio.test");
    expect(urlWeb(parseEnv({ NODE_ENV: "test", ALLOWED_ORIGINS: "https://*.ficticio.test" }))).toBeNull();
  });

  it("rechaza http fuera de localhost", () => {
    expect(falla({ NODE_ENV: "test", WEB_URL: "http://kiron.ficticio.test" })).toMatch(/WEB_URL: Debe usar https/);
    expect(urlWeb(parseEnv({ NODE_ENV: "test", WEB_URL: "http://localhost:5173" }))).toBe("http://localhost:5173");
  });
});
