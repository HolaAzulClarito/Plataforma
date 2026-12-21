/* Rutas de autenticación real (Etapa 2, Bloque 7). Contrato en packages/shared/src/auth.ts:
   POST /auth/sesion     LoginBody -> 200 SesionInfo + cookies | 401 genérico | 429 (+ Retry-After) | 503
   POST /auth/salir      -> 204, revoca la sesión de este dispositivo y borra las cookies
   POST /auth/recuperar  RecuperarBody -> 202 { mensaje } siempre igual
   POST /auth/restablecer RestablecerBody -> 200 { mensaje } + borra las cookies | 400 enlace o contraseña | 429 | 503
   POST /auth/registro   RegistroBody -> 202 { mensaje } siempre igual | 400 datos | 429 | 503
   POST /auth/confirmar  ConfirmarBody -> 200 SesionInfo + cookies | 400 enlace inválido | 429 | 503
   GET  /auth/yo         -> 200 SesionInfo | 401

   Todo /auth/* pasa por verificarOrigen (CSRF, también login CSRF). Las respuestas nunca incluyen cuentaId, tokens ni
   el correo recibido.

   Todavía no se monta en app.ts: eso es el Bloque 8 y solo con AUTH_MODE=supabase (env.ts aún lo rechaza). */
import { Hono } from "hono";
import type { Context } from "hono";
import {
  AUTH_MENSAJES,
  ConfirmarBodySchema,
  LoginBodySchema,
  RecuperarBodySchema,
  RegistroBodySchema,
  RestablecerBodySchema,
  type RecuperarResponse,
  type RegistroResponse,
  type RestablecerResponse,
  type SesionInfo,
} from "@kiron/shared";
import { env } from "../../env";
import { v } from "../../lib/http";
import { originMatcher } from "../../lib/origins";
import { fotoDeSesion } from "../perfil/avatares";
import {
  escribirCookiesSesion,
  leerCookiesSesion,
  limpiarCookiesSesion,
  readSession,
  verificarOrigen,
  type OpcionesSesion,
  type SesionActual,
  type SesionVars,
} from "../../lib/session";
import {
  BloqueoError,
  cerrarSesion,
  confirmarCuenta,
  iniciarSesion,
  recuperarPassword,
  registrarCuenta,
  restablecerPassword,
  type OpcionesAuth,
} from "./service";

export interface OpcionesRutasAuth {
  auth?: OpcionesAuth;
  sesion?: OpcionesSesion;
  /* Orígenes permitidos además del propio (por defecto ALLOWED_ORIGINS). */
  origenes?: readonly string[];
}

/* 429 con Retry-After: bloqueo H-002 o límite de peticiones de Supabase. Cualquier otro error sigue a onError. */
const bloqueo = (c: Context, e: unknown) => {
  if (!(e instanceof BloqueoError)) throw e;
  c.header("Retry-After", String(e.reintentarEn));
  return c.json({ error: AUTH_MENSAJES.demasiadosIntentos }, 429);
};

/* Solo lo que dice el contrato: nunca el id de la cuenta. */
const info = (s: SesionActual): SesionInfo => ({
  rol: s.rol,
  perfilCompleto: s.perfilCompleto,
  nombre: s.nombre,
  ...fotoDeSesion(s.foto),
  ...(s.pendientes?.length ? { pendientes: s.pendientes } : {}),
  ...(s.confirmarNombre ? { confirmarNombre: true } : {}),
});

export const authRoutes = (o: OpcionesRutasAuth = {}) => {
  const sesionOpc: OpcionesSesion = { marca: o.auth?.marca, ...o.sesion };
  return new Hono<SesionVars>()
    .use("/auth/*", verificarOrigen(originMatcher([...(o.origenes ?? env.ALLOWED_ORIGINS)]), sesionOpc))
    /* Respuestas con datos de sesión: que ningún caché las guarde. */
    .use("/auth/*", async (c, next) => {
      await next();
      c.header("Cache-Control", "no-store");
    })
    .post("/auth/sesion", v("json", LoginBodySchema), async (c) => {
      const { email, password } = c.req.valid("json");
      try {
        const { tokens, sesion } = await iniciarSesion(email, password, o.auth);
        escribirCookiesSesion(c, tokens, sesionOpc);
        return c.json(info(sesion), 200);
      } catch (e) {
        return bloqueo(c, e);
      }
    })
    .post("/auth/salir", async (c) => {
      const { accessToken } = leerCookiesSesion(c, sesionOpc);
      await cerrarSesion(accessToken, o.auth);
      limpiarCookiesSesion(c, sesionOpc);
      return c.body(null, 204);
    })
    .post("/auth/recuperar", v("json", RecuperarBodySchema), async (c) => {
      await recuperarPassword(c.req.valid("json").email, o.auth);
      return c.json({ mensaje: AUTH_MENSAJES.recuperacionEnviada } satisfies RecuperarResponse, 202);
    })
    /* Se borran las cookies: el navegador pudo tener abierta otra cuenta, y las sesiones de esta ya se cerraron. */
    .post("/auth/restablecer", v("json", RestablecerBodySchema), async (c) => {
      const { token, password } = c.req.valid("json");
      try {
        await restablecerPassword(token, password, o.auth);
      } catch (e) {
        return bloqueo(c, e);
      }
      limpiarCookiesSesion(c, sesionOpc);
      return c.json({ mensaje: AUTH_MENSAJES.passwordRestablecida } satisfies RestablecerResponse, 200);
    })
    .post("/auth/registro", v("json", RegistroBodySchema), async (c) => {
      try {
        await registrarCuenta(c.req.valid("json"), o.auth);
      } catch (e) {
        return bloqueo(c, e);
      }
      return c.json({ mensaje: AUTH_MENSAJES.registroEnviado } satisfies RegistroResponse, 202);
    })
    /* Activa la cuenta y deja la sesión abierta: la persona llega del correo directo a su panel. */
    .post("/auth/confirmar", v("json", ConfirmarBodySchema), async (c) => {
      try {
        const { tokens, sesion } = await confirmarCuenta(c.req.valid("json").token, o.auth);
        escribirCookiesSesion(c, tokens, sesionOpc);
        return c.json(info(sesion), 200);
      } catch (e) {
        return bloqueo(c, e);
      }
    })
    .get("/auth/yo", readSession(sesionOpc), (c) => {
      const sesion = c.get("sesion");
      if (!sesion) return c.json({ error: AUTH_MENSAJES.sinSesion }, 401);
      return c.json(info(sesion), 200);
    });
};
