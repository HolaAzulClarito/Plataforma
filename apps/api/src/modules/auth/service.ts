/* Inicio y cierre de sesión con Supabase Auth (Etapa 2, Bloque 7). Flujo de docs/plan-migracion-wordpress.md, sección 3.3:
   1. Bloqueo H-002 (estadoBloqueo): si está bloqueado, 429 sin intentar el login ni registrar el intento.
   2. signInWithPassword. Si las credenciales no sirven, migrarPasswordLegado; si migra, segundo signInWithPassword.
   3. Perfil en public.perfiles de esta marca. Decisiones del 04/12/2026:
      - Sin perfil en la marca: 401 genérico, cuenta como fallido y se revoca la sesión que Supabase acaba de emitir.
      - Rol admin: 401 genérico (igual que sin perfil) hasta definir el doble factor ([FALTA DATO] proveedor de 2FA).
   4. Se registra el intento (exitoso o no) y, si falló, 401 genérico.
   Cierre: se revoca en Supabase la sesión de este dispositivo (scope local); si falla, igual se borran las cookies.
   Recuperación: resetPasswordForEmail sin redirectTo (Supabase usa su Site URL). Siempre la misma respuesta.

   Nunca registra correos, contraseñas, hashes ni tokens: solo códigos de error. Falla de Supabase o de la base: 503 genérico. */
import { createClient } from "@supabase/supabase-js";
import { AUTH_MENSAJES } from "@kiron/shared";
import { env, type Env } from "../../env";
import { HttpError } from "../../lib/http";
import { perfilDeCuenta, type SesionActual, type Tokens } from "../../lib/session";
import { adminClientOptions, getSupabaseAdmin } from "../../lib/supabase-admin";
import { migrarPasswordLegado, type ResultadoMigracion } from "../migracion/service";
import { estadoBloqueo, registrarIntento, type OpcionesIntentos } from "./intentos";

type Marca = Env["MARCA"];

const SERVICIO_NO_DISPONIBLE = "Servicio no disponible. Intenta de nuevo en unos minutos.";
const servicio = () => new HttpError(503, SERVICIO_NO_DISPONIBLE);

/* Rol que puede entrar por POST /api/auth/sesion mientras no haya doble factor para admin. */
export const ROLES_LOGIN = new Set<SesionActual["rol"]>(["mvz"]);

/* Lo único que se usa de Supabase Auth para estas rutas. Contrato:
   iniciar:   { cuentaId, tokens } si las credenciales son válidas; null si no. Falla del servicio -> HttpError 503.
   revocar:   cierra la sesión de ese access token. Nunca lanza (es de mejor esfuerzo).
   recuperar: pide el correo de restablecimiento. Nunca lanza ni dice si la cuenta existe. */
export interface AuthSupabase {
  iniciar(email: string, password: string): Promise<{ cuentaId: string; tokens: Tokens } | null>;
  revocar(accessToken: string): Promise<void>;
  recuperar(email: string): Promise<void>;
}

export interface OpcionesAuth {
  supabase?: AuthSupabase | null;
  migrar?: (email: string, password: string) => Promise<ResultadoMigracion>;
  marca?: Marca;
  intentos?: OpcionesIntentos;
}

/* ---------- Supabase ---------- */

type ErrorAuth = { status?: number; code?: string } | null;
interface ClienteLogin {
  signInWithPassword(c: { email: string; password: string }): Promise<{
    data: { user: { id: string } | null; session: { access_token: string; refresh_token: string; expires_in?: number } | null };
    error: ErrorAuth;
  }>;
  resetPasswordForEmail(email: string): Promise<{ error: ErrorAuth }>;
}
interface ClienteAdmin {
  signOut(jwt: string, scope?: "global" | "local" | "others"): Promise<{ error: ErrorAuth }>;
}

/* Errores de signInWithPassword que significan "no entra" (no una falla del servicio). */
const CODIGOS_NO_ENTRA = new Set(["invalid_credentials", "email_not_confirmed", "user_banned", "user_not_found", "validation_failed", "weak_password"]);
const noEntra = (e: NonNullable<ErrorAuth>): boolean => (e.code ? CODIGOS_NO_ENTRA.has(e.code) : e.status === 400 || e.status === 422);
const codigo = (e: unknown): string => {
  const c = (e as { code?: unknown; status?: unknown } | null) ?? {};
  return typeof c.code === "string" && /^[a-z0-9_]{1,64}$/i.test(c.code) ? c.code : typeof c.status === "number" ? String(c.status) : "desconocido";
};

/* Envuelve Supabase con el contrato de AuthSupabase. Recibe fábricas para poder probarlo. */
export function crearAuthSupabase(login: () => ClienteLogin, admin: () => ClienteAdmin): AuthSupabase {
  return {
    async iniciar(email, password) {
      let r: Awaited<ReturnType<ClienteLogin["signInWithPassword"]>>;
      try {
        r = await login().signInWithPassword({ email, password });
      } catch {
        throw servicio();
      }
      if (r.error) {
        if (noEntra(r.error)) return null;
        throw servicio();
      }
      const { user, session } = r.data;
      if (!user || !session) return null;
      return {
        cuentaId: user.id,
        tokens: { accessToken: session.access_token, refreshToken: session.refresh_token, expiraEn: session.expires_in ?? 3600 },
      };
    },
    async revocar(accessToken) {
      try {
        const { error } = await admin().signOut(accessToken, "local");
        /* Un token ya vencido o revocado no es una falla. */
        if (error && error.status !== 401 && error.status !== 403 && error.status !== 404) console.error(`[auth] no se pudo revocar la sesión (código ${codigo(error)})`);
      } catch (e) {
        console.error(`[auth] no se pudo revocar la sesión (código ${codigo(e)})`);
      }
    },
    async recuperar(email) {
      try {
        const { error } = await login().resetPasswordForEmail(email);
        if (error) console.error(`[auth] recuperación no enviada (código ${codigo(error)})`);
      } catch (e) {
        console.error(`[auth] recuperación no enviada (código ${codigo(e)})`);
      }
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
  return crearAuthSupabase(
    () => createClient(url, llave, adminClientOptions).auth as unknown as ClienteLogin,
    () => admin.auth.admin as unknown as ClienteAdmin,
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
      if (perfil && ROLES_LOGIN.has(perfil.rol)) sesion = perfil;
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
