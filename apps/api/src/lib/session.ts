/* Sesión real con Supabase Auth y cookies (Etapa 2, Bloque 6). Decisiones del 04/12/2026 (Bloque 0):
   - Validación: cada petición con sesión consulta a Supabase Auth con getUser(access_token). Detecta cuentas borradas o
     sesiones revocadas al instante.
   - Cookies httpOnly, SameSite=Lax y Path=/. Fuera de desarrollo, además Secure y prefijo __Host- (sin Domain: solo este
     origen). Web y API comparten origen: en producción el servidor de Grupo Garvo; en Render de pruebas, un rewrite de
     /api/* en el sitio estático.
       sesión     -> access token de Supabase, Max-Age = su vigencia (1 h por defecto).
       renovación -> refresh token, Max-Age = 7 días. Si el access token venció, la API lo renueva en el servidor.
   - CSRF: las peticiones que escriben (POST, PUT, PATCH, DELETE) con cookie de sesión, y todo /api/auth/*, se rechazan
     (403) si su Origin no es este mismo origen ni está en ALLOWED_ORIGINS.
   - El rol y el perfil salen de public.perfiles (marca de esta API), nunca del token ni de user_metadata.

   Todavía no se monta en app.ts: eso es el Bloque 8 y solo con AUTH_MODE=supabase. Con AUTH_MODE=demo nada de esto corre.
   Nunca registra tokens, correos ni contraseñas. Las fallas de Supabase o de la base salen como 503 genérico (falla
   cerrada: sin poder validar, no hay sesión). */
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { createClient } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";
import { AUTH_MENSAJES, datosPendientes, type Role, type SesionInfo } from "@kiron/shared";
import { env, type Env } from "../env";
import { withDb } from "./db";
import { registrarFallaAuth } from "./diagnostico";
import { HttpError } from "./http";
import { adminClientOptions, getSupabaseAdmin } from "./supabase-admin";

type Marca = Env["MARCA"];

export const COOKIE_SESION = "kiron_sesion";
export const COOKIE_RENOVACION = "kiron_renovacion";
/* 7 días (decisión del 04/12/2026). */
export const RENOVACION_MAX_AGE = 7 * 24 * 60 * 60;
/* Si Supabase no informa la vigencia del access token, se usa la suya por defecto. */
export const SESION_MAX_AGE_DEFECTO = 60 * 60;
/* Un token más largo no es de Supabase: se descarta sin consultarlo. */
export const TOKEN_MAX = 4096;

const SERVICIO_NO_DISPONIBLE = "Servicio no disponible. Intenta de nuevo en unos minutos.";

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  /* Segundos de vigencia del access token. */
  expiraEn: number;
}

/* Sesión de la petición: la cuenta de Supabase y su perfil en esta marca. */
export type SesionActual = SesionInfo & { cuentaId: string };

/* role se conserva por compatibilidad con las rutas actuales, que leen c.get("role"). */
export type SesionVars = { Variables: { sesion: SesionActual | null; role: Role | null } };

/* Lo único que se usa de Supabase Auth. Contrato:
   usuario: { id } si el token es válido; null si es inválido o venció. Falla del servicio -> HttpError 503.
   renovar: tokens nuevos; null si el refresh token es inválido, ya se usó o venció. Falla del servicio -> HttpError 503. */
export interface ProveedorAuth {
  usuario(accessToken: string): Promise<{ id: string } | null>;
  renovar(refreshToken: string): Promise<Tokens | null>;
}

export interface OpcionesSesion {
  proveedor?: ProveedorAuth | null;
  marca?: Marca;
  /* Secure + prefijo __Host-. Por defecto, en todo menos desarrollo (localhost sin https). */
  seguro?: boolean;
}

/* ---------- Supabase ---------- */

type ErrorAuth = { status?: number; code?: string } | null;
interface ClienteAuth {
  getUser(jwt: string): Promise<{ data: { user: { id: string } | null }; error: ErrorAuth }>;
  refreshSession(s: { refresh_token: string }): Promise<{
    data: { session: { access_token: string; refresh_token: string; expires_in?: number } | null };
    error: ErrorAuth;
  }>;
}

/* Errores que significan "token o sesión no válidos" (no una falla del servicio). */
const CODIGOS_INVALIDOS = new Set([
  "bad_jwt",
  "session_not_found",
  "session_expired",
  "user_not_found",
  "user_banned",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "no_authorization",
]);
const esInvalido = (e: NonNullable<ErrorAuth>): boolean => (e.code ? CODIGOS_INVALIDOS.has(e.code) : e.status === 400 || e.status === 401 || e.status === 403);

/* Envuelve el cliente de Supabase con el contrato de ProveedorAuth. Recibe fábricas para poder probarlo. */
export function crearProveedorSupabase(validar: () => ClienteAuth, renovar: () => ClienteAuth): ProveedorAuth {
  const servicio = () => new HttpError(503, SERVICIO_NO_DISPONIBLE);
  return {
    async usuario(accessToken) {
      let r: Awaited<ReturnType<ClienteAuth["getUser"]>>;
      try {
        r = await validar().getUser(accessToken);
      } catch (e) {
        registrarFallaAuth("validación de sesión no disponible", e);
        throw servicio();
      }
      if (r.error) {
        if (esInvalido(r.error)) return null;
        registrarFallaAuth("validación de sesión no disponible", r.error);
        throw servicio();
      }
      return r.data.user ? { id: r.data.user.id } : null;
    },
    async renovar(refreshToken) {
      let r: Awaited<ReturnType<ClienteAuth["refreshSession"]>>;
      try {
        r = await renovar().refreshSession({ refresh_token: refreshToken });
      } catch (e) {
        registrarFallaAuth("renovación de sesión no disponible", e);
        throw servicio();
      }
      if (r.error) {
        if (esInvalido(r.error)) return null;
        registrarFallaAuth("renovación de sesión no disponible", r.error);
        throw servicio();
      }
      const s = r.data.session;
      if (!s) return null;
      return { accessToken: s.access_token, refreshToken: s.refresh_token, expiraEn: s.expires_in ?? SESION_MAX_AGE_DEFECTO };
    },
  };
}

/* Proveedor real. getUser(jwt) usa el cliente admin compartido (no guarda sesión). La renovación usa un cliente nuevo en
   cada llamada: refreshSession guarda la sesión del usuario en el cliente y no debe quedar en el compartido. */
export const proveedorSupabase = (): ProveedorAuth | null => {
  const admin = getSupabaseAdmin();
  if (!admin || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const url = env.SUPABASE_URL;
  const llave = env.SUPABASE_SERVICE_ROLE_KEY;
  return crearProveedorSupabase(
    () => admin.auth as unknown as ClienteAuth,
    () => createClient(url, llave, adminClientOptions).auth as unknown as ClienteAuth,
  );
};

/* ---------- Cookies ---------- */

const esSeguro = (o: OpcionesSesion) => o.seguro ?? env.NODE_ENV !== "development";

const atributos = (seguro: boolean, maxAge: number) =>
  ({ httpOnly: true, sameSite: "Lax", path: "/", maxAge, ...(seguro ? { secure: true, prefix: "host" as const } : {}) }) as const;

/* Escribe las dos cookies de sesión (al iniciar sesión o al renovar). */
export function escribirCookiesSesion(c: Context, t: Tokens, opciones: OpcionesSesion = {}): void {
  const seguro = esSeguro(opciones);
  const vigencia = Number.isFinite(t.expiraEn) && t.expiraEn > 0 ? Math.floor(t.expiraEn) : SESION_MAX_AGE_DEFECTO;
  setCookie(c, COOKIE_SESION, t.accessToken, atributos(seguro, vigencia));
  setCookie(c, COOKIE_RENOVACION, t.refreshToken, atributos(seguro, RENOVACION_MAX_AGE));
}

/* Borra las dos cookies (al cerrar sesión o si la sesión ya no es válida). */
export function limpiarCookiesSesion(c: Context, opciones: OpcionesSesion = {}): void {
  const seguro = esSeguro(opciones);
  deleteCookie(c, COOKIE_SESION, atributos(seguro, 0));
  deleteCookie(c, COOKIE_RENOVACION, atributos(seguro, 0));
}

/* Lee las cookies. Un valor vacío o demasiado largo se trata como ausente. */
export function leerCookiesSesion(c: Context, opciones: OpcionesSesion = {}): { accessToken: string | null; refreshToken: string | null } {
  const prefijo = esSeguro(opciones) ? "host" : undefined;
  const limpio = (v: string | undefined) => (v && v.length <= TOKEN_MAX ? v : null);
  return { accessToken: limpio(getCookie(c, COOKIE_SESION, prefijo)), refreshToken: limpio(getCookie(c, COOKIE_RENOVACION, prefijo)) };
}

/* ---------- Validación ---------- */

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

const esColumnaFaltante = (err: unknown): boolean => {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "42703" || e?.cause?.code === "42703";
};

/* Perfil de la cuenta en esta marca. Sin perfil en la marca no hay sesión aquí. */
export async function perfilDeCuenta(cuentaId: string, marca: Marca = env.MARCA): Promise<SesionActual | null> {
  type FilaPerfil = {
    rol: Role;
    perfil_completo: boolean;
    nombre: string | null;
    foto: string | null;
    telefono: string | null;
    nombre_confirmado?: boolean;
  };
  const [p] = await withDb(async (db) => {
    try {
      return filas<FilaPerfil>(
        await db.execute(
          sql`select rol, perfil_completo, nombre, foto, telefono, nombre_confirmado from public.perfiles where cuenta_id = ${cuentaId} and marca = ${marca}`,
        ),
      );
    } catch (err) {
      if (!esColumnaFaltante(err)) throw err;
      return filas<FilaPerfil>(
        await db.execute(sql`select rol, perfil_completo, nombre, foto, telefono from public.perfiles where cuenta_id = ${cuentaId} and marca = ${marca}`),
      );
    }
  });
  if (!p) return null;
  const pendientes = datosPendientes(p);
  return {
    cuentaId,
    rol: p.rol,
    perfilCompleto: p.perfil_completo,
    nombre: p.nombre,
    ...(p.foto ? { foto: p.foto } : {}),
    ...(pendientes.length ? { pendientes } : {}),
    ...(p.nombre_confirmado === false ? { confirmarNombre: true } : {}),
  };
}

/* Resuelve la sesión de la petición: valida el access token; si venció o falta, renueva con el refresh token y escribe
   cookies nuevas; si nada sirve, borra las cookies. Devuelve null sin sesión. */
export async function resolverSesion(c: Context, opciones: OpcionesSesion = {}): Promise<SesionActual | null> {
  const { accessToken, refreshToken } = leerCookiesSesion(c, opciones);
  if (!accessToken && !refreshToken) return null;
  const proveedor = opciones.proveedor === undefined ? proveedorSupabase() : opciones.proveedor;
  if (!proveedor) throw new HttpError(503, SERVICIO_NO_DISPONIBLE);

  let usuario = accessToken ? await proveedor.usuario(accessToken) : null;
  if (!usuario && refreshToken) {
    const nuevos = await proveedor.renovar(refreshToken);
    if (nuevos) {
      usuario = await proveedor.usuario(nuevos.accessToken);
      if (usuario) escribirCookiesSesion(c, nuevos, opciones);
    }
  }
  if (!usuario) {
    limpiarCookiesSesion(c, opciones);
    return null;
  }
  return perfilDeCuenta(usuario.id, opciones.marca);
}

/* ---------- Middlewares ---------- */

/* Lee la sesión si hay cookies; no exige nada. Reemplaza a readRole cuando AUTH_MODE=supabase (Bloque 8). */
export const readSession = (opciones: OpcionesSesion = {}) =>
  createMiddleware<SesionVars>(async (c, next) => {
    const sesion = await resolverSesion(c, opciones);
    c.set("sesion", sesion);
    c.set("role", sesion?.rol ?? null);
    await next();
  });

/* Exige sesión con un rol: sin sesión 401; con otro rol 403. Va después de readSession. */
/* Un administrador también pasa por lo del médico (16/12/2026): con su propia cuenta se inscribe, hace el examen y
   descarga sus constancias para probar sus cambios ("Panel de usuario"). Lo del administrador sigue siendo solo suyo. */
export const cubreRol = (actual: Role, pedido: Role): boolean => actual === pedido || (pedido === "mvz" && actual === "admin");

export const requireSession = (rol: Role) =>
  createMiddleware<SesionVars>(async (c, next) => {
    const sesion = c.get("sesion");
    if (!sesion) return c.json({ error: AUTH_MENSAJES.sinSesion }, 401);
    if (!cubreRol(sesion.rol, rol)) return c.json({ error: AUTH_MENSAJES.sinPermiso }, 403);
    await next();
  });

/* CSRF: con cookies de por medio, una petición que escribe debe venir de este origen o de uno permitido.
   Aplica a métodos que escriben si la petición trae cookie de sesión, y siempre a /api/auth/* (login CSRF).
   Sin Origin se acepta solo Sec-Fetch-Site: same-origin. */
const METODOS_QUE_ESCRIBEN = new Set(["POST", "PUT", "PATCH", "DELETE"]);
export const verificarOrigen = (permitido: (origin: string) => string | null, opciones: OpcionesSesion = {}) =>
  createMiddleware(async (c, next) => {
    if (!METODOS_QUE_ESCRIBEN.has(c.req.method)) return next();
    const { accessToken, refreshToken } = leerCookiesSesion(c, opciones);
    if (!accessToken && !refreshToken && !new URL(c.req.url).pathname.startsWith("/api/auth/")) return next();
    const origin = c.req.header("origin");
    const ok = origin ? origin === new URL(c.req.url).origin || permitido(origin) !== null : c.req.header("sec-fetch-site") === "same-origin";
    if (!ok) return c.json({ error: AUTH_MENSAJES.sinPermiso }, 403);
    return next();
  });
