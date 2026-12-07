/* Inicio y cierre de sesión con Supabase Auth (Etapa 2, Bloque 7). Flujo de docs/plan-migracion-wordpress.md, sección 3.3:
   1. Bloqueo H-002 (estadoBloqueo): si está bloqueado, 429 sin intentar el login ni registrar el intento.
   2. signInWithPassword. Si las credenciales no sirven, migrarPasswordLegado; si migra, segundo signInWithPassword.
   3. Perfil en public.perfiles de esta marca. Decisiones del 04/12/2026:
      - Sin perfil en la marca: 401 genérico, cuenta como fallido y se revoca la sesión que Supabase acaba de emitir.
      - Rol admin: 401 genérico (igual que sin perfil) hasta definir el doble factor ([FALTA DATO] proveedor de 2FA).
        Excepción del 07/12/2026: con ADMIN_SIN_2FA=si (solo pruebas; env.ts lo rechaza en producción) el admin entra.
   4. Se registra el intento (exitoso o no) y, si falló, 401 genérico.
   Cierre: se revoca en Supabase la sesión de este dispositivo (scope local); si falla, igual se borran las cookies.
   Recuperación: resetPasswordForEmail con redirectTo <WEB_URL>/restablecer. Siempre la misma respuesta.
   Restablecer: verifyOtp del token_hash del correo, se descartan las contraseñas de WordPress pendientes de ese correo
   (si no, la contraseña vieja de WordPress pisaría la nueva en el siguiente inicio de sesión), se fija la nueva y se
   cierran todas las sesiones de la cuenta.
   Límite de peticiones de Supabase (over_request_rate_limit): 429 con Retry-After, sin contar como intento fallido.

   Nunca registra correos, contraseñas, hashes ni tokens: solo códigos de error. Falla de Supabase o de la base: 503 genérico. */
import { createClient } from "@supabase/supabase-js";
import { AUTH_MENSAJES } from "@kiron/shared";
import { env, urlWeb, type Env } from "../../env";
import { registrarFallaAuth } from "../../lib/diagnostico";
import { HttpError } from "../../lib/http";
import { perfilDeCuenta, type SesionActual, type Tokens } from "../../lib/session";
import { adminClientOptions, getSupabaseAdmin } from "../../lib/supabase-admin";
import { descartarPasswordLegado, migrarPasswordLegado, type ResultadoMigracion } from "../migracion/service";
import { estadoBloqueo, registrarIntento, type OpcionesIntentos } from "./intentos";

type Marca = Env["MARCA"];

const SERVICIO_NO_DISPONIBLE = "Servicio no disponible. Intenta de nuevo en unos minutos.";
const servicio = () => new HttpError(503, SERVICIO_NO_DISPONIBLE);

/* Roles que pueden entrar por POST /api/auth/sesion. admin solo con ADMIN_SIN_2FA=si (pruebas) hasta tener doble factor. */
export const rolesLogin = (adminSin2fa: boolean): ReadonlySet<SesionActual["rol"]> => new Set<SesionActual["rol"]>(adminSin2fa ? ["mvz", "admin"] : ["mvz"]);

/* Lo único que se usa de Supabase Auth para estas rutas. Contrato:
   iniciar:               { cuentaId, tokens } si las credenciales son válidas; null si no. Falla del servicio -> 503;
                          límite de peticiones -> BloqueoError (429).
   revocar:               cierra la sesión de ese access token. Nunca lanza (es de mejor esfuerzo).
   revocarTodas:          cierra todas las sesiones de la cuenta de ese access token. Nunca lanza.
   recuperar:             pide el correo de restablecimiento. Nunca lanza ni dice si la cuenta existe.
   verificarRecuperacion: canjea el token del correo (un solo uso). null si no es válido, venció o ya se usó.
   fijarPassword:         "ok", o "fuera_de_politica" si Supabase no acepta la contraseña. Falla del servicio -> 503. */
export interface AuthSupabase {
  iniciar(email: string, password: string): Promise<{ cuentaId: string; tokens: Tokens } | null>;
  revocar(accessToken: string): Promise<void>;
  revocarTodas(accessToken: string): Promise<void>;
  recuperar(email: string): Promise<void>;
  verificarRecuperacion(token: string): Promise<{ cuentaId: string; email: string | null; accessToken: string } | null>;
  fijarPassword(cuentaId: string, password: string): Promise<"ok" | "fuera_de_politica">;
}

export interface OpcionesAuth {
  supabase?: AuthSupabase | null;
  migrar?: (email: string, password: string) => Promise<ResultadoMigracion>;
  /* Descarta las contraseñas de WordPress pendientes de un correo (por defecto descartarPasswordLegado). */
  descartarLegado?: (email: string) => Promise<void>;
  marca?: Marca;
  intentos?: OpcionesIntentos;
  /* Deja entrar al admin sin doble factor (por defecto ADMIN_SIN_2FA de env). */
  adminSin2fa?: boolean;
}

/* ---------- Supabase ---------- */

type ErrorAuth = { status?: number; code?: string } | null;
interface ClienteLogin {
  signInWithPassword(c: { email: string; password: string }): Promise<{
    data: { user: { id: string } | null; session: { access_token: string; refresh_token: string; expires_in?: number } | null };
    error: ErrorAuth;
  }>;
  resetPasswordForEmail(email: string, opciones?: { redirectTo?: string }): Promise<{ error: ErrorAuth }>;
  verifyOtp(p: { token_hash: string; type: "recovery" }): Promise<{
    data: { user: { id: string; email?: string | null } | null; session: { access_token: string } | null };
    error: ErrorAuth;
  }>;
}
interface ClienteAdmin {
  signOut(jwt: string, scope?: "global" | "local" | "others"): Promise<{ error: ErrorAuth }>;
  updateUserById(id: string, atributos: { password: string }): Promise<{ error: ErrorAuth }>;
}

/* Errores de signInWithPassword que significan "no entra" (no una falla del servicio). */
const CODIGOS_NO_ENTRA = new Set(["invalid_credentials", "email_not_confirmed", "user_banned", "user_not_found", "validation_failed", "weak_password"]);
const noEntra = (e: NonNullable<ErrorAuth>): boolean => (e.code ? CODIGOS_NO_ENTRA.has(e.code) : e.status === 400 || e.status === 422);
/* Límite de peticiones de Supabase Auth. Todas las peticiones salen de la IP de esta API: no es culpa de la persona. */
const esLimite = (e: NonNullable<ErrorAuth>): boolean => e.code === "over_request_rate_limit" || e.status === 429;
/* Espera sugerida al topar el límite: Supabase cuenta por ventanas de 5 minutos. */
export const ESPERA_LIMITE_SUPABASE = 60;
/* Token del correo que no sirve: vencido, ya usado o inexistente. */
const CODIGOS_ENLACE = new Set(["otp_expired", "validation_failed", "bad_jwt", "user_not_found"]);
const enlaceNoSirve = (e: NonNullable<ErrorAuth>): boolean =>
  e.code ? CODIGOS_ENLACE.has(e.code) : e.status === 400 || e.status === 401 || e.status === 403 || e.status === 404 || e.status === 422;
const CODIGOS_POLITICA = new Set(["weak_password", "validation_failed"]);

/* Envuelve Supabase con el contrato de AuthSupabase. Recibe fábricas para poder probarlo.
   redirectTo: a dónde regresa el enlace del correo de recuperación (<WEB_URL>/restablecer). */
export function crearAuthSupabase(login: () => ClienteLogin, admin: () => ClienteAdmin, opciones: { redirectTo?: string | null } = {}): AuthSupabase {
  const cerrar = async (accessToken: string, scope: "global" | "local") => {
    try {
      const { error } = await admin().signOut(accessToken, scope);
      /* Un token ya vencido o revocado no es una falla. */
      if (error && error.status !== 401 && error.status !== 403 && error.status !== 404) registrarFallaAuth("no se pudo revocar la sesión", error);
    } catch (e) {
      registrarFallaAuth("no se pudo revocar la sesión", e);
    }
  };
  return {
    async iniciar(email, password) {
      let r: Awaited<ReturnType<ClienteLogin["signInWithPassword"]>>;
      try {
        r = await login().signInWithPassword({ email, password });
      } catch (e) {
        registrarFallaAuth("inicio de sesión no disponible", e);
        throw servicio();
      }
      if (r.error) {
        if (noEntra(r.error)) return null;
        if (esLimite(r.error)) {
          registrarFallaAuth("límite de peticiones de Supabase Auth", r.error);
          throw new BloqueoError(ESPERA_LIMITE_SUPABASE);
        }
        registrarFallaAuth("inicio de sesión no disponible", r.error);
        throw servicio();
      }
      const { user, session } = r.data;
      if (!user || !session) return null;
      return {
        cuentaId: user.id,
        tokens: { accessToken: session.access_token, refreshToken: session.refresh_token, expiraEn: session.expires_in ?? 3600 },
      };
    },
    revocar: (accessToken) => cerrar(accessToken, "local"),
    revocarTodas: (accessToken) => cerrar(accessToken, "global"),
    async recuperar(email) {
      try {
        const { error } = await login().resetPasswordForEmail(email, opciones.redirectTo ? { redirectTo: opciones.redirectTo } : undefined);
        if (error) registrarFallaAuth("recuperación no enviada", error);
      } catch (e) {
        registrarFallaAuth("recuperación no enviada", e);
      }
    },
    async verificarRecuperacion(token) {
      let r: Awaited<ReturnType<ClienteLogin["verifyOtp"]>>;
      try {
        r = await login().verifyOtp({ token_hash: token, type: "recovery" });
      } catch (e) {
        registrarFallaAuth("verificación del enlace no disponible", e);
        throw servicio();
      }
      if (r.error) {
        if (esLimite(r.error)) {
          registrarFallaAuth("límite de peticiones de Supabase Auth", r.error);
          throw new BloqueoError(ESPERA_LIMITE_SUPABASE);
        }
        if (enlaceNoSirve(r.error)) return null;
        registrarFallaAuth("verificación del enlace no disponible", r.error);
        throw servicio();
      }
      const { user, session } = r.data;
      if (!user || !session) return null;
      return { cuentaId: user.id, email: user.email ?? null, accessToken: session.access_token };
    },
    async fijarPassword(cuentaId, password) {
      let error: ErrorAuth;
      try {
        ({ error } = await admin().updateUserById(cuentaId, { password }));
      } catch (e) {
        registrarFallaAuth("cambio de contraseña no disponible", e);
        throw servicio();
      }
      if (!error) return "ok";
      if (error.code ? CODIGOS_POLITICA.has(error.code) : error.status === 422) return "fuera_de_politica";
      registrarFallaAuth("cambio de contraseña no disponible", error);
      throw servicio();
    },
  };
}

/* Proveedor real. Login y recuperación usan un cliente nuevo por llamada: signInWithPassword guarda la sesión del
   usuario en el cliente y no debe quedar en el compartido. La revocación usa el cliente admin. */
export const authSupabase = (): AuthSupabase | null => {
  const admin = getSupabaseAdmin();
  if (!admin || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const url = env.SUPABASE_URL;
  const llave = env.SUPABASE_SERVICE_ROLE_KEY;
  const web = urlWeb(env);
  return crearAuthSupabase(
    () => createClient(url, llave, adminClientOptions).auth as unknown as ClienteLogin,
    () => admin.auth.admin as unknown as ClienteAdmin,
    { redirectTo: web ? `${web}/restablecer` : null },
  );
};

const resolverSupabase = (o: OpcionesAuth): AuthSupabase => {
  const s = o.supabase === undefined ? authSupabase() : o.supabase;
  if (!s) throw servicio();
  return s;
};

/* ---------- Casos de uso ---------- */

export class BloqueoError extends HttpError {
  constructor(readonly reintentarEn: number) {
    super(429, AUTH_MENSAJES.demasiadosIntentos);
  }
}

/* Inicia sesión. Devuelve los tokens para las cookies y la sesión; lanza 401, 429 o 503. */
export async function iniciarSesion(email: string, password: string, opciones: OpcionesAuth = {}): Promise<{ tokens: Tokens; sesion: SesionActual }> {
  const marca = opciones.marca ?? env.MARCA;
  const intentos: OpcionesIntentos = { marca, ...opciones.intentos };
  const supabase = resolverSupabase(opciones);
  const migrar = opciones.migrar ?? ((e: string, p: string) => migrarPasswordLegado(e, p, marca));
  const roles = rolesLogin(opciones.adminSin2fa ?? env.ADMIN_SIN_2FA === "si");

  const bloqueo = await estadoBloqueo(email, intentos);
  if (bloqueo.bloqueado) throw new BloqueoError(bloqueo.reintentarEn ?? 1);

  let r = await supabase.iniciar(email, password);
  if (!r) {
    const m = await migrar(email, password);
    if (m.estado === "migrada") r = await supabase.iniciar(email, password);
  }

  let sesion: SesionActual | null = null;
  try {
    if (r) {
      const perfil = await perfilDeCuenta(r.cuentaId, marca);
      if (perfil && roles.has(perfil.rol)) sesion = perfil;
    }
    await registrarIntento(email, sesion !== null, intentos);
  } catch (e) {
    if (r) await supabase.revocar(r.tokens.accessToken);
    throw e;
  }

  if (!r || !sesion) {
    /* Credenciales válidas pero sin perfil en esta marca o con un rol que aún no entra aquí: no queda sesión abierta. */
    if (r) await supabase.revocar(r.tokens.accessToken);
    throw new HttpError(401, AUTH_MENSAJES.credencialesInvalidas);
  }
  return { tokens: r.tokens, sesion };
}

/* Revoca la sesión de este dispositivo si hay access token. No lanza: cerrar sesión siempre termina. */
export async function cerrarSesion(accessToken: string | null, opciones: OpcionesAuth = {}): Promise<void> {
  if (!accessToken) return;
  const supabase = opciones.supabase === undefined ? authSupabase() : opciones.supabase;
  if (supabase) await supabase.revocar(accessToken);
}

/* Pide el correo de restablecimiento. No lanza ni distingue si la cuenta existe. */
export async function recuperarPassword(email: string, opciones: OpcionesAuth = {}): Promise<void> {
  const supabase = opciones.supabase === undefined ? authSupabase() : opciones.supabase;
  if (!supabase) {
    console.error("[auth] recuperación no enviada (código sin_configuracion)");
    return;
  }
  await supabase.recuperar(email);
}

/* Restablece la contraseña con el token del correo de recuperación. Orden (docs/plan-migracion-wordpress.md, 3.3):
   1. Canjea el token (un solo uso). Inválido, vencido o ya usado: 400 enlaceInvalido.
   2. Descarta las contraseñas de WordPress pendientes de ese correo, en todas las marcas. Va antes de fijar la nueva:
      si la base falla, no cambia nada (503); si después falla Supabase, la persona pide otro enlace y no queda una
      contraseña de WordPress capaz de pisar la nueva.
   3. Fija la contraseña nueva. Si Supabase no la acepta: 400 passwordRechazada (el token ya se usó: pide otro enlace).
   4. Cierra todas las sesiones de la cuenta, también la que abrió el token. */
export async function restablecerPassword(token: string, password: string, opciones: OpcionesAuth = {}): Promise<void> {
  const supabase = resolverSupabase(opciones);
  const descartar = opciones.descartarLegado ?? descartarPasswordLegado;

  const v = await supabase.verificarRecuperacion(token);
  if (!v) throw new HttpError(400, AUTH_MENSAJES.enlaceInvalido);

  let resultado: "ok" | "fuera_de_politica";
  try {
    if (!v.email) {
      console.error("[auth] restablecer: la cuenta no tiene correo (código sin_correo)");
      throw servicio();
    }
    await descartar(v.email);
    resultado = await supabase.fijarPassword(v.cuentaId, password);
  } finally {
    await supabase.revocarTodas(v.accessToken);
  }
  if (resultado === "fuera_de_politica") throw new HttpError(400, AUTH_MENSAJES.passwordRechazada);
}
