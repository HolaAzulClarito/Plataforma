/* PATCH /api/me/perfil (solo AUTH_MODE=supabase; app.ts lo monta después de readSession y requireSession("mvz")). */
import { Hono } from "hono";
import { PerfilBodySchema, type SesionInfo } from "@kiron/shared";
import { v } from "../../lib/http";
import { usuarioActual } from "../../lib/usuario";
import { completarPerfil } from "./service";

export const perfilMe = (marca?: Parameters<typeof completarPerfil>[2]) =>
  new Hono().patch("/perfil", v("json", PerfilBodySchema), async (c) => {
    const p = await completarPerfil(usuarioActual(c), c.req.valid("json"), marca);
    return c.json({ rol: p.rol, perfilCompleto: p.perfilCompleto, nombre: p.nombre } satisfies SesionInfo, 200);
  });
