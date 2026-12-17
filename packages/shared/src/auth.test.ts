/* Contrato de autenticación (Etapa 2, Bloque 1). Solo datos ficticios. */
import { describe, expect, it } from "vitest";
import {
  AUTH_MENSAJES,
  bytesUtf8,
  EMAIL_MAX,
  EmailSchema,
  LoginBodySchema,
  NIVELES_ELEGIBLES,
  NOMBRE_MAX,
  PASSWORD_MAX,
  PASSWORD_NUEVA_MAX_BYTES,
  PasswordNuevaSchema,
  PasswordSchema,
  PerfilBodySchema,
  RecuperarBodySchema,
  RestablecerBodySchema,
  SesionInfoSchema,
} from "./auth";

const CORREO = "persona@ficticio.test";

describe("Mensajes de autenticación", () => {
  it("son los textos acordados en el plan (sección 3.3) y la API de demo", () => {
    expect(AUTH_MENSAJES.credencialesInvalidas).toBe("Correo o contraseña incorrectos");
    expect(AUTH_MENSAJES.demasiadosIntentos).toBe("Demasiados intentos. Intenta más tarde.");
    expect(AUTH_MENSAJES.sinSesion).toBe("Inicia sesión para continuar");
    expect(AUTH_MENSAJES.sinPermiso).toBe("No tienes permiso para esta acción");
  });

  it("el mensaje de recuperación no revela si la cuenta existe", () => {
    expect(AUTH_MENSAJES.recuperacionEnviada).toMatch(/^Si el correo está registrado/);
  });
});

describe("EmailSchema", () => {
  it("recorta espacios y pasa a minúsculas", () => {
    expect(EmailSchema.parse("  Persona@Ficticio.TEST ")).toBe(CORREO);
  });

  it("rechaza vacíos, formatos inválidos y direcciones demasiado largas", () => {
    for (const malo of ["", "   ", "persona", "persona@", "@ficticio.test", "persona @ficticio.test", "a@b"]) {
      expect(EmailSchema.safeParse(malo).success, malo).toBe(false);
    }
    const largo = `${"a".repeat(EMAIL_MAX - "@ficticio.test".length + 1)}@ficticio.test`;
    expect(EmailSchema.safeParse(largo).success).toBe(false);
  });

  it("rechaza lo que no es texto", () => {
    for (const malo of [null, undefined, 123, {}]) expect(EmailSchema.safeParse(malo).success).toBe(false);
  });
});

describe("PasswordSchema", () => {
  it("no recorta ni transforma la contraseña", () => {
    expect(PasswordSchema.parse("  con espacios  ")).toBe("  con espacios  ");
    expect(PasswordSchema.parse("Ñandú-1")).toBe("Ñandú-1");
  });

  it("acepta contraseñas cortas o de más de 72 bytes (la política la aplica la API con 401, no con 400)", () => {
    expect(PasswordSchema.safeParse("a").success).toBe(true);
    expect(PasswordSchema.safeParse("ñ".repeat(60)).success).toBe(true); // 120 bytes
  });

  it("rechaza vacía, no texto y cuerpos enormes", () => {
    expect(PasswordSchema.safeParse("").success).toBe(false);
    expect(PasswordSchema.safeParse(null).success).toBe(false);
    expect(PasswordSchema.safeParse("x".repeat(PASSWORD_MAX)).success).toBe(true);
    expect(PasswordSchema.safeParse("x".repeat(PASSWORD_MAX + 1)).success).toBe(false);
  });
});

describe("POST /api/auth/sesion: LoginBodySchema", () => {
  it("acepta correo y contraseña; normaliza solo el correo", () => {
    expect(LoginBodySchema.parse({ email: " PERSONA@ficticio.test", password: " Clave-Ficticia " })).toEqual({ email: CORREO, password: " Clave-Ficticia " });
  });

  it("descarta campos extra", () => {
    expect(LoginBodySchema.parse({ email: CORREO, password: "x", rol: "admin" })).toEqual({ email: CORREO, password: "x" });
  });

  it("rechaza cuerpos incompletos o inválidos", () => {
    for (const malo of [{}, { email: CORREO }, { password: "x" }, { email: "no-es-correo", password: "x" }, { email: CORREO, password: "" }, null, "texto"]) {
      expect(LoginBodySchema.safeParse(malo).success, JSON.stringify(malo)).toBe(false);
    }
  });
});

describe("POST /api/auth/recuperar: RecuperarBodySchema", () => {
  it("acepta un correo y lo normaliza", () => {
    expect(RecuperarBodySchema.parse({ email: "Persona@Ficticio.test" })).toEqual({ email: CORREO });
  });

  it("rechaza sin correo o con correo inválido", () => {
    for (const malo of [{}, { email: "" }, { email: "x@" }, { email: 1 }]) expect(RecuperarBodySchema.safeParse(malo).success).toBe(false);
  });
});

describe("Respuesta de sesión: SesionInfoSchema (sesion, yo, perfil)", () => {
  it("acepta mvz y admin, con o sin nombre", () => {
    expect(SesionInfoSchema.parse({ rol: "mvz", perfilCompleto: false, nombre: null })).toEqual({ rol: "mvz", perfilCompleto: false, nombre: null });
    expect(SesionInfoSchema.safeParse({ rol: "admin", perfilCompleto: true, nombre: "Persona Ficticia" }).success).toBe(true);
  });

  it("rechaza roles fuera de mvz y admin, y campos faltantes o de otro tipo", () => {
    for (const malo of [
      { rol: "instructor", perfilCompleto: true, nombre: null },
      { rol: "medico", perfilCompleto: true, nombre: null },
      { rol: "mvz", nombre: null },
      { rol: "mvz", perfilCompleto: "si", nombre: null },
      { rol: "mvz", perfilCompleto: true },
      { rol: "mvz", perfilCompleto: true, nombre: "x".repeat(NOMBRE_MAX + 1) },
    ]) {
      expect(SesionInfoSchema.safeParse(malo).success, JSON.stringify(malo)).toBe(false);
    }
  });
});

describe("PATCH /api/me/perfil: PerfilBodySchema", () => {
  it("acepta cédula, nivel y nombre opcional; normaliza la cédula", () => {
    expect(PerfilBodySchema.parse({ nombre: "  Persona Ficticia ", cedula: "1234-567", nivel: "medico_veterinario" })).toEqual({
      nombre: "Persona Ficticia",
      cedula: "1234567",
      nivel: "medico_veterinario",
    });
    expect(PerfilBodySchema.parse({ cedula: "12 345", nivel: "estudiante" })).toEqual({ cedula: "12345", nivel: "estudiante" });
  });

  it("la cédula es opcional en valor (en trámite): null o vacía quedan en null, pero el campo se envía", () => {
    expect(PerfilBodySchema.parse({ cedula: null, nivel: "otro" }).cedula).toBeNull();
    expect(PerfilBodySchema.parse({ cedula: "  ", nivel: "otro" }).cedula).toBeNull();
    expect(PerfilBodySchema.safeParse({ nivel: "otro" }).success).toBe(false);
  });

  it("rechaza cédulas con letras o de más de 8 dígitos, con el mensaje compartido", () => {
    for (const cedula of ["ABC123", "123456789", "12.345"]) {
      const r = PerfilBodySchema.safeParse({ cedula, nivel: "estudiante" });
      expect(r.success, cedula).toBe(false);
      expect(r.error?.issues[0]?.message).toBe(AUTH_MENSAJES.cedulaInvalida);
    }
  });

  it("siglas: texto libre y opcional; limpia espacios, vacío = null y tope de 30", () => {
    expect(PerfilBodySchema.parse({ cedula: null })).toEqual({ cedula: null });
    expect(PerfilBodySchema.parse({ cedula: null, siglas: "  M.V.Z.   Esp. " }).siglas).toBe("M.V.Z. Esp.");
    expect(PerfilBodySchema.parse({ cedula: null, siglas: "  " }).siglas).toBeNull();
    expect(PerfilBodySchema.safeParse({ cedula: null, siglas: "x".repeat(31) }).success).toBe(false);
  });

  it("solo niveles elegibles: sin_dato no es una opción al completar el perfil", () => {
    expect(NIVELES_ELEGIBLES).toEqual(["medico_veterinario", "estudiante", "otro"]);
    for (const nivel of NIVELES_ELEGIBLES) expect(PerfilBodySchema.safeParse({ cedula: null, nivel }).success).toBe(true);
    for (const nivel of ["sin_dato", "mvz", ""]) expect(PerfilBodySchema.safeParse({ cedula: null, nivel }).success, String(nivel)).toBe(false);
  });

  it("rechaza nombre vacío o demasiado largo, y descarta el rol o perfil_completo enviados por el cliente", () => {
    expect(PerfilBodySchema.safeParse({ nombre: "   ", cedula: null, nivel: "otro" }).success).toBe(false);
    expect(PerfilBodySchema.safeParse({ nombre: "x".repeat(NOMBRE_MAX + 1), cedula: null, nivel: "otro" }).success).toBe(false);
    expect(PerfilBodySchema.parse({ cedula: null, nivel: "otro", rol: "admin", perfilCompleto: true })).toEqual({ cedula: null, nivel: "otro" });
  });
});

describe("Restablecer contraseña", () => {
  const TOKEN = "a".repeat(56);

  it("contraseña nueva: de 8 caracteres a 72 bytes, sin recortar ni transformar", () => {
    expect(PasswordNuevaSchema.parse(" Ocho1234 ")).toBe(" Ocho1234 ");
    expect(PasswordNuevaSchema.safeParse("Siete12").success).toBe(false);
    expect(PasswordNuevaSchema.safeParse("x".repeat(PASSWORD_NUEVA_MAX_BYTES)).success).toBe(true);
    expect(PasswordNuevaSchema.safeParse("x".repeat(PASSWORD_NUEVA_MAX_BYTES + 1)).success).toBe(false);
    /* 40 letras acentuadas son 80 bytes: Supabase las rechazaría. */
    const r = PasswordNuevaSchema.safeParse("á".repeat(40));
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(AUTH_MENSAJES.passwordPolitica);
  });

  it("bytesUtf8 cuenta como UTF-8: ASCII 1, acentos 2, BMP 3, emoji 4, sustituto suelto 3", () => {
    expect(bytesUtf8("")).toBe(0);
    expect(bytesUtf8("abc")).toBe(3);
    expect(bytesUtf8("ñandú")).toBe(7);
    expect(bytesUtf8("€")).toBe(3);
    expect(bytesUtf8("\u{1F98A}x")).toBe(5);
    expect(bytesUtf8("\uD800")).toBe(3);
  });

  it("el token del correo solo admite la forma opaca de Supabase", () => {
    expect(RestablecerBodySchema.safeParse({ token: TOKEN, password: "Ocho1234" }).success).toBe(true);
    expect(RestablecerBodySchema.safeParse({ token: "pkce_" + TOKEN, password: "Ocho1234" }).success).toBe(true);
    for (const malo of ["", "corto", "a".repeat(257), TOKEN + "&type=x", TOKEN + " "]) {
      expect(RestablecerBodySchema.safeParse({ token: malo, password: "Ocho1234" }).success, malo).toBe(false);
    }
  });

  it("los mensajes no revelan datos de la cuenta", () => {
    expect(AUTH_MENSAJES.enlaceInvalido).toMatch(/Pide uno nuevo/);
    expect(AUTH_MENSAJES.passwordRestablecida).toMatch(/iniciar sesión/);
  });
});
