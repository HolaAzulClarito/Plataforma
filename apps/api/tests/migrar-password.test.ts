/* migrarPasswordLegado (Etapa 2, Bloque 4): SQL real sobre PGlite con las migraciones de supabase/ y un cliente admin
   de Supabase simulado. Solo datos ficticios; las contraseñas son inventadas. */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { SUPABASE_PASSWORD_MAX_BYTES, migrarPasswordLegado, type AdminAuth } from "../src/modules/migracion/service";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";

let t: TestDb | undefined;
afterEach(async () => {
  setDbForTests(undefined);
  vi.restoreAllMocks();
  await t?.close();
  t = undefined;
});

const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await t!.pg.query<T>(sql, params)).rows;
const md5 = (s: string) => createHash("md5").update(s, "utf8").digest("hex");

/* Vector phpass del WordPress de Kirón (contraseña inventada; ver password-wordpress.test.ts). */
const CLAVE = "Prueba-Kiron-2026!";
const PHPASS = "$P$BEuioMpZJyGcXiZYAroS1tJo3.oiXx0";
const CORREO = "persona1@ficticio.test";

/* Cliente admin simulado: registra las llamadas y responde lo que se le indique. */
const adminFalso = (respuesta: Awaited<ReturnType<AdminAuth["updateUserById"]>> | Error = { error: null }) => {
  const llamadas: { id: string; password: string }[] = [];
  const admin: AdminAuth = {
    updateUserById: async (id, { password }) => {
      llamadas.push({ id, password });
      if (respuesta instanceof Error) throw respuesta;
      return respuesta;
    },
  };
  return { admin, llamadas };
};

/* Base con una persona: cuenta en Auth (opcional) y contraseña de WordPress en una o más marcas. */
const preparar = async (hashes: Partial<Record<"kiron" | "petspharma", string>>, { conCuenta = true } = {}) => {
  t = await createTestDb();
  setDbForTests(t.db);
  const id = conCuenta ? await fakeAccount(t.pg, 1) : null;
  for (const [marca, hash] of Object.entries(hashes)) {
    await q("insert into legado.usuarios (marca, wp_id, email, cuenta_id) values ($1, 1, $2, $3)", [marca, CORREO, id]);
    await q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ($1, 1, $2, 'phpass', $3)", [marca, CORREO, hash]);
  }
  return id;
};

const pendientes = () => q<{ marca: string; hash: string | null; migrado: boolean }>("select marca, hash, migrado_en is not null as migrado from legado.password_legado order by marca");

describe("migrarPasswordLegado: hash válido", () => {
  it("migra: actualiza la contraseña en Supabase Auth y marca y vacía el hash", async () => {
    const id = await preparar({ kiron: PHPASS });
    const { admin, llamadas } = adminFalso();
    expect(await migrarPasswordLegado(CORREO, CLAVE, "kiron", admin)).toEqual({ estado: "migrada", cuentaId: id, marcaOrigen: "kiron" });
    expect(llamadas).toEqual([{ id, password: CLAVE }]);
    expect(await pendientes()).toEqual([{ marca: "kiron", hash: null, migrado: true }]);
  }, 60_000);

  it("acepta el correo con mayúsculas y espacios", async () => {
    await preparar({ kiron: PHPASS });
    expect((await migrarPasswordLegado("  PERSONA1@Ficticio.TEST ", CLAVE, "kiron", adminFalso().admin)).estado).toBe("migrada");
  }, 60_000);

  it("con varias marcas prueba primero la de esta API y marca todas las del correo", async () => {
    await preparar({ kiron: md5("Otra-Clave-Ficticia"), petspharma: PHPASS });
    const r = await migrarPasswordLegado(CORREO, CLAVE, "kiron", adminFalso().admin);
    expect(r).toMatchObject({ estado: "migrada", marcaOrigen: "petspharma" });
    expect(await pendientes()).toEqual([
      { marca: "kiron", hash: null, migrado: true },
      { marca: "petspharma", hash: null, migrado: true },
    ]);
  }, 60_000);

  it("una vez migrada ya no hay legado: el siguiente intento es sin_legado y no llama a Supabase", async () => {
    await preparar({ kiron: PHPASS });
    await migrarPasswordLegado(CORREO, CLAVE, "kiron", adminFalso().admin);
    const { admin, llamadas } = adminFalso();
    expect(await migrarPasswordLegado(CORREO, CLAVE, "kiron", admin)).toEqual({ estado: "sin_legado" });
    expect(llamadas).toEqual([]);
  }, 60_000);

  it("funciona conectado como kiron_api (permisos del Bloque 2, sin acceso a tablas de legado)", async () => {
    await preparar({ kiron: PHPASS });
    await t!.pg.exec("set role kiron_api");
    try {
      expect((await migrarPasswordLegado(CORREO, CLAVE, "kiron", adminFalso().admin)).estado).toBe("migrada");
    } finally {
      await t!.pg.exec("reset role");
    }
    expect(await pendientes()).toEqual([{ marca: "kiron", hash: null, migrado: true }]);
  }, 60_000);
});

describe("migrarPasswordLegado: sin migrar", () => {
  it("hash que no coincide: no_coincide, sin llamar a Supabase y sin tocar el hash", async () => {
    await preparar({ kiron: PHPASS });
    const { admin, llamadas } = adminFalso();
    expect(await migrarPasswordLegado(CORREO, CLAVE + "x", "kiron", admin)).toEqual({ estado: "no_coincide" });
    expect(llamadas).toEqual([]);
    expect(await pendientes()).toEqual([{ marca: "kiron", hash: PHPASS, migrado: false }]);
  }, 60_000);

  it("sin registro legado: sin_legado", async () => {
    await preparar({});
    const { admin, llamadas } = adminFalso();
    expect(await migrarPasswordLegado("nadie@ficticio.test", CLAVE, "kiron", admin)).toEqual({ estado: "sin_legado" });
    expect(llamadas).toEqual([]);
  }, 60_000);

  it("coincide pero no hay cuenta en Supabase Auth: sin_cuenta, sin marcar", async () => {
    await preparar({ kiron: PHPASS }, { conCuenta: false });
    const { admin, llamadas } = adminFalso();
    expect(await migrarPasswordLegado(CORREO, CLAVE, "kiron", admin)).toEqual({ estado: "sin_cuenta" });
    expect(llamadas).toEqual([]);
    expect(await pendientes()).toEqual([{ marca: "kiron", hash: PHPASS, migrado: false }]);
  }, 60_000);
});

describe("migrarPasswordLegado: contraseña fuera de la política de Supabase", () => {
  it("más de 72 bytes: fuera_de_politica sin llamar a Supabase y sin marcar", async () => {
    const larga = "ñ".repeat(37); // 74 bytes, 37 caracteres
    expect(Buffer.byteLength(larga, "utf8")).toBeGreaterThan(SUPABASE_PASSWORD_MAX_BYTES);
    await preparar({ kiron: md5(larga) });
    const { admin, llamadas } = adminFalso();
    expect(await migrarPasswordLegado(CORREO, larga, "kiron", admin)).toEqual({ estado: "fuera_de_politica" });
    expect(llamadas).toEqual([]);
    expect(await pendientes()).toEqual([{ marca: "kiron", hash: md5(larga), migrado: false }]);
  }, 60_000);

  it("exactamente 72 bytes sí se intenta migrar", async () => {
    const justa = "a".repeat(SUPABASE_PASSWORD_MAX_BYTES);
    await preparar({ kiron: md5(justa) });
    expect((await migrarPasswordLegado(CORREO, justa, "kiron", adminFalso().admin)).estado).toBe("migrada");
  }, 60_000);

  for (const error of [
    { status: 422, code: "weak_password" },
    { status: 400, code: "validation_failed" },
    { status: 422 },
  ]) {
    it(`Supabase la rechaza (${JSON.stringify(error)}): fuera_de_politica y el hash se conserva`, async () => {
      await preparar({ kiron: md5("abc") }); // más corta que el mínimo típico de Supabase
      const { admin, llamadas } = adminFalso({ error });
      expect(await migrarPasswordLegado(CORREO, "abc", "kiron", admin)).toEqual({ estado: "fuera_de_politica" });
      expect(llamadas).toHaveLength(1);
      expect(await pendientes()).toEqual([{ marca: "kiron", hash: md5("abc"), migrado: false }]);
    }, 60_000);
  }
});

describe("migrarPasswordLegado: fallas de servicio", () => {
  const falla503 = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => null,
      (err: unknown) => err,
    );
    expect(e).toBeInstanceOf(HttpError);
    expect((e as HttpError).status).toBe(503);
    return e as HttpError;
  };

  it("otro error de Supabase (no de política): 503 genérico, sin marcar", async () => {
    await preparar({ kiron: PHPASS });
    await falla503(migrarPasswordLegado(CORREO, CLAVE, "kiron", adminFalso({ error: { status: 500, code: "unexpected_failure" } }).admin));
    expect(await pendientes()).toEqual([{ marca: "kiron", hash: PHPASS, migrado: false }]);
  }, 60_000);

  it("Supabase no responde (excepción): 503 sin repetir el mensaje original", async () => {
    await preparar({ kiron: PHPASS });
    const e = await falla503(migrarPasswordLegado(CORREO, CLAVE, "kiron", adminFalso(new Error(`fetch failed ${CORREO} ${CLAVE}`)).admin));
    expect(e.message).not.toContain(CORREO);
    expect(e.message).not.toContain(CLAVE);
  }, 60_000);

  it("sin cliente admin configurado: 503 (solo si la contraseña coincide)", async () => {
    await preparar({ kiron: PHPASS });
    await falla503(migrarPasswordLegado(CORREO, CLAVE, "kiron", null));
    expect(await migrarPasswordLegado(CORREO, CLAVE + "x", "kiron", null)).toEqual({ estado: "no_coincide" });
  }, 60_000);

  it("falla de la base: 503 genérico de withDb", async () => {
    await preparar({ kiron: PHPASS });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await t!.pg.exec("revoke execute on function legado.legado_hashes_por_email(text) from kiron_api");
    await t!.pg.exec("set role kiron_api");
    try {
      await falla503(migrarPasswordLegado(CORREO, CLAVE, "kiron", adminFalso().admin));
    } finally {
      await t!.pg.exec("reset role");
    }
  }, 60_000);
});

describe("Sin datos sensibles en registros", () => {
  it("ningún resultado ni registro incluye correo, contraseña ni hash", async () => {
    await preparar({ kiron: PHPASS });
    const salida: string[] = [];
    for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void salida.push(a.map(String).join(" ")));

    const resultados = [
      await migrarPasswordLegado(CORREO, CLAVE + "x", "kiron", adminFalso().admin),
      await migrarPasswordLegado(CORREO, CLAVE, "kiron", adminFalso({ error: { status: 422, code: "weak_password" } }).admin),
      await migrarPasswordLegado(CORREO, CLAVE, "kiron", adminFalso().admin),
    ];
    await migrarPasswordLegado(CORREO, CLAVE, "kiron", adminFalso(new Error(CLAVE)).admin).catch(() => {});

    const texto = JSON.stringify(resultados) + salida.join("\n");
    for (const sensible of [CORREO, CLAVE, PHPASS]) expect(texto).not.toContain(sensible);
    expect(salida).toEqual([]);
  }, 60_000);
});
