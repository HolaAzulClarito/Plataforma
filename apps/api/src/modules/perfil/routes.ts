/* /api/me/perfil (solo AUTH_MODE=supabase; app.ts lo monta después de readSession y requireSession("mvz")).
   PATCH completa o actualiza el perfil; POST /perfil/confirmar-nombre confirma el nombre una sola vez en primer acceso
   (K-11); GET lo devuelve para precargar Mi perfil. Sin foto de perfil (se quitó el 22/12/2026).
   Al quedar el registro completo (nombre y teléfono) se otorgan una sola vez los puntos de la regla "registro" (K-38). */
import { Hono } from "hono";
import { ConfirmarNombreBodySchema, PerfilBodySchema, type SesionInfo } from "@kiron/shared";
import { v } from "../../lib/http";
import type { SesionActual } from "../../lib/session";
import { usuarioActual } from "../../lib/usuario";
import { otorgarRegistroCompleto } from "../club/service";
import { completarPerfil, confirmarNombre, leerPerfil } from "./service";

const aSesionInfo = (p: SesionActual): SesionInfo => {
  /* Registro completo: perfil completo y sin datos pendientes. Los puntos solo se otorgan la primera vez. */
  const puntosRegistro = p.rol === "mvz" && p.perfilCompleto && !p.pendientes?.length ? otorgarRegistroCompleto(p.cuentaId) : 0;
  return {
    rol: p.rol,
    perfilCompleto: p.perfilCompleto,
    nombre: p.nombre,
    ...(p.pendientes?.length ? { pendientes: p.pendientes } : {}),
    ...(p.confirmarNombre ? { confirmarNombre: true } : {}),
    ...(puntosRegistro > 0 ? { puntosRegistro } : {}),
  };
};

export const perfilMe = (marca?: Parameters<typeof completarPerfil>[2]) =>
  new Hono()
    .get("/perfil", async (c) => c.json(await leerPerfil(usuarioActual(c), marca)))
    .patch("/perfil", v("json", PerfilBodySchema), async (c) => {
      const p = await completarPerfil(usuarioActual(c), c.req.valid("json"), marca);
      return c.json(aSesionInfo(p), 200);
    })
    .post("/perfil/confirmar-nombre", v("json", ConfirmarNombreBodySchema), async (c) => {
      const p = await confirmarNombre(usuarioActual(c), c.req.valid("json").nombre, marca);
      return c.json(aSesionInfo(p), 200);
    });
