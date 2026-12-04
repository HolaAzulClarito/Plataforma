/* Quién es "yo" en /api/me/* (Etapa 2, Bloque 8). app.ts lo fija según AUTH_MODE:
   - demo:     el médico de demo (DEMO_USER.name), como siempre (ADR-003).
   - supabase: el id de la cuenta de la sesión real (cuentaId). Decisión del 04/12/2026: los módulos que aún viven en el
               store en memoria (academia, webinars, club) usan ese id como clave; cada médico ve solo lo suyo y se pierde
               al reiniciar la API hasta que tengan tablas en Supabase.
   Las rutas leen usuarioActual(c); si nadie lo fijó, responde 401 en vez de caer en el médico de demo. */
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { AUTH_MENSAJES, DEMO_USER } from "@kiron/shared";
import { HttpError } from "./http";
import type { SesionVars } from "./session";

declare module "hono" {
  interface ContextVariableMap {
    usuario: string;
  }
}

/* Un cuentaId de Supabase (UUID). Los nombres del store de demo nunca tienen esta forma. */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esCuentaId = (u: string): boolean => UUID_RE.test(u);

export const usuarioActual = (c: Context): string => {
  const u = c.get("usuario") as string | undefined;
  if (!u) throw new HttpError(401, AUTH_MENSAJES.sinSesion);
  return u;
};

/* AUTH_MODE=demo: va después de requireRole("mvz"). */
export const usuarioDemo = createMiddleware(async (c, next) => {
  c.set("usuario", DEMO_USER.name);
  await next();
});

/* AUTH_MODE=supabase: va después de readSession y requireSession("mvz"). */
export const usuarioDeSesion = createMiddleware<SesionVars>(async (c, next) => {
  const s = c.get("sesion");
  if (!s) return c.json({ error: AUTH_MENSAJES.sinSesion }, 401);
  c.set("usuario", s.cuentaId);
  await next();
});
