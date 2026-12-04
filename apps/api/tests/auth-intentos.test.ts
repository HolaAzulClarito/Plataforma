/* Intentos de login y bloqueo temporal (H-002, Etapa 2 Bloque 5), contra las migraciones reales en PGlite.
   Reglas: 5 fallidos en 15 minutos bloquean; ventana deslizante; un éxito reinicia el conteo. Solo datos ficticios. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { INTENTOS_MAX, VENTANA_MINUTOS, correoHash, estadoBloqueo, limpiarIntentos, registrarIntento } from "../src/modules/auth/intentos";
import { createTestDb, type TestDb } from "./db/pglite";

const SECRETO = "secreto-ficticio-de-pruebas-0123456789";
const CORREO = "persona1@ficticio.test";
const OPC = { marca: "kiron" as const, secreto: SECRETO };

let t: TestDb;
beforeEach(async () => {
  t = await createTestDb();
  setDbForTests(t.db);
  await t.pg.exec("set role kiron_api"); // el rol de producción, con sus permisos y RLS
}, 60_000);
afterEach(async () => {
  setDbForTests(undefined);
  vi.restoreAllMocks();
  await t.close();
});

/* Inserta intentos con fecha en el pasado (minutos atrás), como superusuario de pruebas. */
const pasado = async (minutos: number[], exitoso = false, email = CORREO, marca = "kiron") => {
  await t.pg.exec("reset role");
  try {
    for (const m of minutos) {
      await t.pg.query("insert into public.intentos_login (marca, correo_hash, exitoso, creado_en) values ($1, $2, $3, now() - make_interval(secs => $4))", [
        marca,
        correoHash(email, SECRETO),
        exitoso,
        m * 60,
      ]);
    }
  } finally {
    await t.pg.exec("set role kiron_api");
  }
};
const fallar = async (n: number, email = CORREO, opc = OPC) => {
  for (let i = 0; i < n; i++) await registrarIntento(email, false, opc);
};
const comoSuper = async <T>(fn: () => Promise<T>) => {
  await t.pg.exec("reset role");
  try {
    return await fn();
  } finally {
    await t.pg.exec("set role kiron_api");
  }
};

describe("correoHash", () => {
  it("HMAC-SHA256 en hex: 64 caracteres, sin el correo, estable y normalizado", () => {
    const h = correoHash(CORREO, SECRETO);
    expect(h).toMatch(/^[a-f0-9]{64}$/);
    expect(h).not.toContain("persona1");
    expect(correoHash("  PERSONA1@Ficticio.TEST ", SECRETO)).toBe(h);
  });

  it("cambia con otro secreto o con otro correo", () => {
    expect(correoHash(CORREO, SECRETO + "x")).not.toBe(correoHash(CORREO, SECRETO));
    expect(correoHash("persona2@ficticio.test", SECRETO)).not.toBe(correoHash(CORREO, SECRETO));
  });
});

describe("Bloqueo: 5 fallidos en 15 minutos", () => {
  it("las reglas confirmadas", () => {
    expect(INTENTOS_MAX).toBe(5);
    expect(VENTANA_MINUTOS).toBe(15);
  });

  it("sin intentos no hay bloqueo", async () => {
    expect(await estadoBloqueo(CORREO, OPC)).toEqual({ bloqueado: false, fallidos: 0, reintentarEn: null });
  });

  it("4 fallidos no bloquean; el 5.º sí, por unos 15 minutos", async () => {
    await fallar(4);
    expect(await estadoBloqueo(CORREO, OPC)).toEqual({ bloqueado: false, fallidos: 4, reintentarEn: null });
    await fallar(1);
    const e = await estadoBloqueo(CORREO, OPC);
    expect(e.bloqueado).toBe(true);
    expect(e.fallidos).toBe(5);
    expect(e.reintentarEn).toBeGreaterThan(VENTANA_MINUTOS * 60 - 30);
    expect(e.reintentarEn).toBeLessThanOrEqual(VENTANA_MINUTOS * 60);
  });

  it("más de 5 fallidos siguen contando como bloqueo, sin pasar de 5 en el conteo", async () => {
    await fallar(8);
    expect(await estadoBloqueo(CORREO, OPC)).toMatchObject({ bloqueado: true, fallidos: 5 });
  });

  it("el correo con mayúsculas o espacios comparte el mismo conteo", async () => {
    await fallar(3);
    await fallar(2, "  Persona1@FICTICIO.test ");
    expect((await estadoBloqueo(CORREO, OPC)).bloqueado).toBe(true);
  });

  it("otro correo y otra marca no se ven afectados", async () => {
    await fallar(5);
    expect((await estadoBloqueo("persona2@ficticio.test", OPC)).bloqueado).toBe(false);
    expect((await estadoBloqueo(CORREO, { ...OPC, marca: "petspharma" })).bloqueado).toBe(false);
  });
});

describe("Ventana deslizante", () => {
  it("fallidos de hace más de 15 minutos ya no cuentan", async () => {
    await pasado([16, 17, 18, 19, 20]);
    expect(await estadoBloqueo(CORREO, OPC)).toEqual({ bloqueado: false, fallidos: 0, reintentarEn: null });
  });

  it("se libera cuando el más antiguo de los últimos 5 sale de la ventana", async () => {
    await pasado([14, 10, 5, 2, 1]); // el más antiguo sale en ~1 minuto
    const e = await estadoBloqueo(CORREO, OPC);
    expect(e.bloqueado).toBe(true);
    expect(e.reintentarEn).toBeGreaterThan(30);
    expect(e.reintentarEn).toBeLessThanOrEqual(60);
  });

  it("con más de 5 fallidos, la espera la marca el 5.º más reciente", async () => {
    await pasado([14, 13, 9, 5, 2, 1]); // los 5 más recientes empiezan en 13 min: faltan ~2 min
    const e = await estadoBloqueo(CORREO, OPC);
    expect(e.reintentarEn).toBeGreaterThan(90);
    expect(e.reintentarEn).toBeLessThanOrEqual(120);
  });

  it("4 en la ventana más uno viejo no bloquean", async () => {
    await pasado([30, 10, 8, 6, 4]);
    expect(await estadoBloqueo(CORREO, OPC)).toMatchObject({ bloqueado: false, fallidos: 4 });
  });
});

describe("Un inicio exitoso reinicia el conteo", () => {
  it("5 fallidos y luego un éxito: desbloqueado", async () => {
    await pasado([10, 9, 8, 7, 6]);
    await pasado([5], true);
    expect(await estadoBloqueo(CORREO, OPC)).toEqual({ bloqueado: false, fallidos: 0, reintentarEn: null });
  });

  it("solo cuentan los fallidos posteriores al último éxito", async () => {
    await pasado([12, 11, 10]);
    await pasado([9], true);
    await pasado([8, 7, 6, 5]);
    expect(await estadoBloqueo(CORREO, OPC)).toMatchObject({ bloqueado: false, fallidos: 4 });
    await registrarIntento(CORREO, false, OPC);
    expect((await estadoBloqueo(CORREO, OPC)).bloqueado).toBe(true);
  });

  it("registrarIntento(exitoso = true) también reinicia", async () => {
    await fallar(4);
    await registrarIntento(CORREO, true, OPC);
    await fallar(4);
    expect(await estadoBloqueo(CORREO, OPC)).toMatchObject({ bloqueado: false, fallidos: 4 });
  });

  it("un éxito de otra marca no reinicia esta", async () => {
    await fallar(5);
    await registrarIntento(CORREO, true, { ...OPC, marca: "petspharma" });
    expect((await estadoBloqueo(CORREO, OPC)).bloqueado).toBe(true);
  });
});

describe("Registro de intentos", () => {
  it("kiron_api guarda marca, hash y resultado; nunca el correo", async () => {
    await registrarIntento(CORREO, false, OPC);
    await registrarIntento(CORREO, true, OPC);
    const filas = await comoSuper(async () => (await t.pg.query<Record<string, unknown>>("select marca, correo_hash, exitoso from public.intentos_login order by id")).rows);
    expect(filas).toEqual([
      { marca: "kiron", correo_hash: correoHash(CORREO, SECRETO), exitoso: false },
      { marca: "kiron", correo_hash: correoHash(CORREO, SECRETO), exitoso: true },
    ]);
    expect(JSON.stringify(filas)).not.toContain("persona1");
  });
});

describe("Limpieza de registros vencidos", () => {
  it("kiron_api borra los de más de 30 días con la función, sin permiso de DELETE", async () => {
    await pasado([45 * 24 * 60, 31 * 24 * 60, 29 * 24 * 60, 1]);
    expect(await limpiarIntentos()).toBe(2);
    expect(await limpiarIntentos()).toBe(0);
    expect(await comoSuper(async () => (await t.pg.query("select count(*)::int as n from public.intentos_login")).rows)).toEqual([{ n: 2 }]);
    await expect(t.pg.query("delete from public.intentos_login")).rejects.toThrow(/permission denied/);
  });

  it("acepta otra ventana en días y rechaza valores inválidos sin tocar la base", async () => {
    await pasado([3 * 24 * 60, 1]);
    expect(await limpiarIntentos(2)).toBe(1);
    for (const d of [0, -1, 1.5, Number.NaN]) await expect(limpiarIntentos(d)).rejects.toThrow(RangeError);
  });

  it("limpiar no afecta un bloqueo vigente", async () => {
    await fallar(5);
    await limpiarIntentos(1);
    expect((await estadoBloqueo(CORREO, OPC)).bloqueado).toBe(true);
  });
});

describe("Fallas: 503 genérico y sin datos sensibles", () => {
  const falla503 = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => null,
      (err: unknown) => err,
    );
    expect(e).toBeInstanceOf(HttpError);
    expect((e as HttpError).status).toBe(503);
  };

  it("sin secreto configurado: 503 sin escribir nada", async () => {
    await falla503(estadoBloqueo(CORREO, { marca: "kiron", secreto: "" }));
    await falla503(registrarIntento(CORREO, false, { marca: "kiron", secreto: "" }));
    expect(await comoSuper(async () => (await t.pg.query("select count(*)::int as n from public.intentos_login")).rows)).toEqual([{ n: 0 }]);
  });

  it("si la base falla, el bloqueo falla cerrado (503) y el registro solo lleva el código del error", async () => {
    const salida: string[] = [];
    for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void salida.push(a.map(String).join(" ")));
    await comoSuper(() => t.pg.exec("revoke select, insert on public.intentos_login from kiron_api; revoke execute on function public.limpiar_intentos_login(integer) from kiron_api"));

    await falla503(estadoBloqueo(CORREO, OPC));
    await falla503(registrarIntento(CORREO, false, OPC));
    await falla503(limpiarIntentos());

    expect(salida.length).toBeGreaterThan(0);
    for (const linea of salida) {
      expect(linea).toMatch(/^\[db\] consulta fallida \(código \w+(: [^()]+)?\)$/);
      expect(linea).not.toContain("persona1");
      expect(linea).not.toContain(correoHash(CORREO, SECRETO));
      expect(linea).not.toContain(SECRETO);
    }
  });
});
