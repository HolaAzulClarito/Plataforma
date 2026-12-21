/* /api/me/perfil (solo AUTH_MODE=supabase; app.ts lo monta después de readSession y requireSession("mvz")).
   PATCH completa o actualiza el perfil; POST /perfil/confirmar-nombre confirma el nombre una sola vez en primer acceso
   (K-11); GET lo devuelve para precargar Mi perfil; PUT/DELETE /perfil/foto cambian la foto. */
import { Hono } from "hono";
import { ConfirmarNombreBodySchema, FotoPerfilBodySchema, PerfilBodySchema, type FotoPerfilRespuesta, type SesionInfo } from "@kiron/shared";
import { v } from "../../lib/http";
import type { SesionActual } from "../../lib/session";
import { usuarioActual } from "../../lib/usuario";
import { fotoDeSesion } from "./avatares";
import { completarPerfil, confirmarNombre, guardarFoto, leerPerfil, quitarFoto } from "./service";

const aSesionInfo = (p: SesionActual): SesionInfo => ({
  rol: p.rol,
  perfilCompleto: p.perfilCompleto,
  nombre: p.nombre,
  ...fotoDeSesion(p.foto),
  ...(p.pendientes?.length ? { pendientes: p.pendientes } : {}),
  ...(p.confirmarNombre ? { confirmarNombre: true } : {}),
});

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
    })
    .put("/perfil/foto", v("json", FotoPerfilBodySchema), async (c) => {
      const foto = await guardarFoto(usuarioActual(c), c.req.valid("json").dataUrl, marca);
      return c.json({ foto } satisfies FotoPerfilRespuesta);
    })
    .delete("/perfil/foto", async (c) => {
      await quitarFoto(usuarioActual(c), marca);
      return c.json({ foto: null } satisfies FotoPerfilRespuesta);
    });
