/* /api/me/perfil (solo AUTH_MODE=supabase; app.ts lo monta después de readSession y requireSession("mvz")).
   PATCH completa o actualiza el perfil; GET lo devuelve para precargar Mi perfil; PUT/DELETE /perfil/foto cambian la foto. */
import { Hono } from "hono";
import { FotoPerfilBodySchema, PerfilBodySchema, type FotoPerfilRespuesta, type SesionInfo } from "@kiron/shared";
import { v } from "../../lib/http";
import { usuarioActual } from "../../lib/usuario";
import { fotoDeSesion } from "./avatares";
import { completarPerfil, guardarFoto, leerPerfil, quitarFoto } from "./service";

export const perfilMe = (marca?: Parameters<typeof completarPerfil>[2]) =>
  new Hono()
    .get("/perfil", async (c) => c.json(await leerPerfil(usuarioActual(c), marca)))
    .patch("/perfil", v("json", PerfilBodySchema), async (c) => {
      const p = await completarPerfil(usuarioActual(c), c.req.valid("json"), marca);
      return c.json(
        {
          rol: p.rol,
          perfilCompleto: p.perfilCompleto,
          nombre: p.nombre,
          ...fotoDeSesion(p.foto),
          ...(p.pendientes?.length ? { pendientes: p.pendientes } : {}),
        } satisfies SesionInfo,
        200,
      );
    })
    .put("/perfil/foto", v("json", FotoPerfilBodySchema), async (c) => {
      const foto = await guardarFoto(usuarioActual(c), c.req.valid("json").dataUrl, marca);
      return c.json({ foto } satisfies FotoPerfilRespuesta);
    })
    .delete("/perfil/foto", async (c) => {
      await quitarFoto(usuarioActual(c), marca);
      return c.json({ foto: null } satisfies FotoPerfilRespuesta);
    });
