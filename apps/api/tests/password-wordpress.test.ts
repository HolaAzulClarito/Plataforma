/* Verificación de contraseñas de WordPress (Etapa 2, Bloque 3). Solo contraseñas inventadas para la prueba. */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { BCRYPT_MAX_COSTO, PHPASS_MAX_LOG2, formatoDeHash, verificarPasswordWordPress as verificar } from "../src/modules/migracion/password-wordpress";

/* Vectores del paquete de migración: generados el 24/11/2026 en el WordPress de Kirón (7.1.4) con contraseñas inventadas.
   wp_check_password() confirmó en el servidor que el primer juego es válido. */
const CASOS = [
  {
    password: "Prueba-Kiron-2026!",
    wp_bcrypt: "$wp$2y$12$KEflKf9JbLzNbQ9yb0ONmeF2448RvkbOSTDecxpI8o6NgJN.pCOBW",
    phpass: "$P$BEuioMpZJyGcXiZYAroS1tJo3.oiXx0",
    md5: "beb1e677b789ac90fcf79baff941e93a",
  },
  {
    password: "contraseña con ñ y acentos áé",
    wp_bcrypt: "$wp$2y$12$MgrQysz5TJ8eJz7lkaZ8Fe2P0stnWBz6BJJ.CaY7F/zim8lasO.py",
    phpass: "$P$BuWAMsj868ecZT7VE1bo1sROmYbqPh.",
    md5: "6b9b28001e71986579af1c1289711257",
  },
  {
    password: "  espacios  ",
    wp_bcrypt: "$wp$2y$12$FvruMEAo.wvpI5qGMEAsTOslgJ7TSKrMVMRLP3pbxtixSn4.zl7yu",
    phpass: "$P$BnC03kq0mWazjz3TNosavvLEdRw0Bg0",
    md5: "9c5c5340d70143e587f7207a52c0e974",
  },
] as const;

/* Vectores públicos e independientes de este código. */
const PHPASS_OPENWALL = { password: "test12345", hash: "$P$9IQRaTwmfeRo7ud9Fh4E2PdI0S3r.L0" }; // test.php de phpass (Openwall)
const BCRYPT_PHP = { password: "rasmuslerdorf", hash: "$2y$10$.vGA1O9wmRjrwAVXD98HNOgsNpDczlqm3Jq7KnEd1rVAGv3Fykk1a" }; // manual de PHP, password_verify
const MD5_PASSWORD = "5f4dcc3b5aa765d61d8327deb882cf99"; // md5("password")

const md5 = (s: string) => createHash("md5").update(s, "utf8").digest("hex");

afterEach(() => vi.restoreAllMocks());

describe("formatoDeHash", () => {
  it("reconoce los formatos de WordPress", () => {
    expect(formatoDeHash(CASOS[0].wp_bcrypt)).toBe("wp_bcrypt");
    expect(formatoDeHash("$wp$2b$12$x")).toBe("wp_bcrypt");
    expect(formatoDeHash(CASOS[0].phpass)).toBe("phpass");
    expect(formatoDeHash("$H$9IQRaTwmfeRo7ud9Fh4E2PdI0S3r.L0")).toBe("phpass");
    for (const p of ["$2y$", "$2a$", "$2b$"]) expect(formatoDeHash(`${p}10$abc`)).toBe("bcrypt");
    expect(formatoDeHash(CASOS[0].md5)).toBe("md5");
    expect(formatoDeHash(CASOS[0].md5.toUpperCase())).toBe("md5");
  });

  it("todo lo demás es desconocido", () => {
    for (const h of ["", "texto", "*", "$1$abc$def", "$2x$10$abc", "$5$rounds=5000$abc", "$argon2id$v=19$m=65536", "a".repeat(31), "g".repeat(32), " " + CASOS[0].md5]) {
      expect(formatoDeHash(h), h).toBe("desconocido");
    }
    for (const h of [null, undefined, 123, {}]) expect(formatoDeHash(h as unknown as string)).toBe("desconocido");
  });
});

describe("Vectores del WordPress de Kirón", () => {
  for (const c of CASOS) {
    for (const formato of ["wp_bcrypt", "phpass", "md5"] as const) {
      it(`${formato}: acepta la correcta y rechaza una distinta (${JSON.stringify(c.password)})`, async () => {
        expect(await verificar(c.password, c[formato])).toBe(true);
        expect(await verificar(c.password + "x", c[formato])).toBe(false);
        expect(await verificar(c.password.toUpperCase(), c[formato])).toBe(false);
      });
    }
  }
});

describe("phpass ($P$ y $H$)", () => {
  it("vector público de phpass", async () => {
    expect(await verificar(PHPASS_OPENWALL.password, PHPASS_OPENWALL.hash)).toBe(true);
    expect(await verificar("test12346", PHPASS_OPENWALL.hash)).toBe(false);
  });

  it("$H$ (phpBB) es el mismo algoritmo con otro prefijo", async () => {
    expect(await verificar(PHPASS_OPENWALL.password, PHPASS_OPENWALL.hash.replace("$P$", "$H$"))).toBe(true);
    expect(await verificar(CASOS[0].password, CASOS[0].phpass.replace("$P$", "$H$"))).toBe(true);
  });

  it("un solo carácter cambiado en el resultado lo invalida", async () => {
    const h = CASOS[0].phpass;
    const otro = h.slice(0, -1) + (h.endsWith(".") ? "/" : ".");
    expect(await verificar(CASOS[0].password, otro)).toBe(false);
  });

  it("rechaza hashes incompletos, con caracteres fuera del alfabeto o de más", async () => {
    const h = CASOS[0].phpass;
    for (const malo of ["$P$", "$P$B", h.slice(0, -1), h + "x", h.slice(0, 20) + "!" + h.slice(21), h.slice(0, 20) + "ñ" + h.slice(21)]) {
      expect(await verificar(CASOS[0].password, malo), malo).toBe(false);
    }
  });

  it("rechaza conteos fuera de rango sin calcular de más", async () => {
    const h = CASOS[0].phpass; // "$P$B..." = 2^13
    const conCuenta = (c: string) => h.slice(0, 3) + c + h.slice(4);
    expect(await verificar(CASOS[0].password, conCuenta("4"))).toBe(false); // 2^6: por debajo del mínimo de phpass
    const inicio = Date.now();
    expect(await verificar(CASOS[0].password, conCuenta("z"))).toBe(false); // 2^63 sin tope; aquí se corta
    expect(await verificar(CASOS[0].password, conCuenta("S"))).toBe(false); // 2^30: válido en phpass, corrupto en WordPress
    expect(Date.now() - inicio).toBeLessThan(1000);
    expect(PHPASS_MAX_LOG2).toBe(20);
  });
});

describe("bcrypt ($2y$, $2a$, $2b$)", () => {
  it("vector público de PHP ($2y$)", async () => {
    expect(await verificar(BCRYPT_PHP.password, BCRYPT_PHP.hash)).toBe(true);
    expect(await verificar("rasmuslerdorF", BCRYPT_PHP.hash)).toBe(false);
  });

  it("$2a$, $2b$ y $2y$ del mismo hash verifican igual", async () => {
    const b = bcrypt.hashSync("Clave-Ficticia-1", 4);
    for (const p of ["$2a$", "$2b$", "$2y$"]) {
      const h = p + b.slice(4);
      expect(await verificar("Clave-Ficticia-1", h), p).toBe(true);
      expect(await verificar("Clave-Ficticia-2", h), p).toBe(false);
    }
  });

  it("rechaza hashes truncados, con caracteres inválidos o con costo fuera de rango", async () => {
    const b = bcrypt.hashSync("Clave-Ficticia-1", 4);
    for (const malo of [b.slice(0, -1), b + "x", "$2y$10$", "$2y$1$" + b.slice(7), b.slice(0, 30) + "!" + b.slice(31), "$2y$03$" + b.slice(7)]) {
      expect(await verificar("Clave-Ficticia-1", malo), malo).toBe(false);
    }
    const inicio = Date.now();
    expect(await verificar("Clave-Ficticia-1", `$2y$${BCRYPT_MAX_COSTO + 1}$` + b.slice(7))).toBe(false);
    expect(await verificar("Clave-Ficticia-1", "$2y$31$" + b.slice(7))).toBe(false);
    expect(Date.now() - inicio).toBeLessThan(1000);
  });
});

describe("WordPress 6.8+ ($wp$2y$)", () => {
  it("no es bcrypt simple: la contraseña sin el prehash HMAC no coincide", async () => {
    expect(await verificar(CASOS[0].password, CASOS[0].wp_bcrypt.substring(3))).toBe(false);
  });

  it("rechaza $wp$ con bcrypt corrupto", async () => {
    for (const malo of ["$wp$2y$12$", "$wp$2y$12$corto", CASOS[0].wp_bcrypt.slice(0, -2), "$wp$2y$99$" + CASOS[0].wp_bcrypt.slice(10)]) {
      expect(await verificar(CASOS[0].password, malo), malo).toBe(false);
    }
  });
});

describe("MD5 simple", () => {
  it("vector público y mayúsculas en el hash", async () => {
    expect(await verificar("password", MD5_PASSWORD)).toBe(true);
    expect(await verificar("password", MD5_PASSWORD.toUpperCase())).toBe(true);
    expect(await verificar("Password", MD5_PASSWORD)).toBe(false);
  });

  it("rechaza 31 o 33 caracteres y letras fuera de hex", async () => {
    for (const malo of [MD5_PASSWORD.slice(1), MD5_PASSWORD + "0", "z" + MD5_PASSWORD.slice(1)]) expect(await verificar("password", malo)).toBe(false);
  });
});

describe("Espacios alrededor de la contraseña", () => {
  it("se prueba tal cual y recortada (WordPress recorta al guardar)", async () => {
    expect(await verificar("  clave-ficticia  ", md5("clave-ficticia"))).toBe(true);
    expect(await verificar("  clave-ficticia  ", md5("  clave-ficticia  "))).toBe(true);
    expect(await verificar("clave-ficticia", md5("  clave-ficticia  "))).toBe(false);
  });

  it("los espacios internos sí cuentan", async () => {
    expect(await verificar("clave ficticia", md5("clave-ficticia"))).toBe(false);
  });
});

describe("Entradas inválidas: false, nunca una excepción", () => {
  it("contraseña o hash vacíos, solo espacios o de otro tipo", async () => {
    expect(await verificar("", CASOS[0].phpass)).toBe(false);
    expect(await verificar("   ", md5(""))).toBe(false);
    expect(await verificar(CASOS[0].password, "")).toBe(false);
    expect(await verificar(CASOS[0].password, "*")).toBe(false);
    for (const v of [null, undefined, 123, {}, []]) {
      await expect(verificar(v as unknown as string, CASOS[0].phpass)).resolves.toBe(false);
      await expect(verificar(CASOS[0].password, v as unknown as string)).resolves.toBe(false);
    }
  });

  it("una contraseña muy larga se procesa sin error", async () => {
    const larga = "x".repeat(1024);
    expect(await verificar(larga, CASOS[0].phpass)).toBe(false);
    expect(await verificar(larga, md5(larga))).toBe(true);
    expect(await verificar(larga, BCRYPT_PHP.hash)).toBe(false);
  });

  it("si la librería de bcrypt falla, responde false", async () => {
    vi.spyOn(bcrypt, "compare").mockRejectedValueOnce(new Error("falla simulada"));
    await expect(verificar(BCRYPT_PHP.password, BCRYPT_PHP.hash)).resolves.toBe(false);
  });
});

describe("Sin registros", () => {
  it("no escribe nada en consola, ni con hashes corruptos", async () => {
    const espias = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    await verificar(CASOS[0].password, CASOS[0].phpass);
    await verificar(CASOS[0].password, "$2y$10$" + "!".repeat(53));
    await verificar(CASOS[0].password, "$P$" + "!".repeat(31));
    await verificar(CASOS[0].password, "texto");
    for (const e of espias) expect(e).not.toHaveBeenCalled();
  });
});
