/* /api/admin/usuarios (rol admin; con sesión real, además doble factor o ADMIN_SIN_2FA en pruebas).
   GET    /usuarios                       ?buscar&nivel&estado&pagina -> UsuariosPagina
   GET    /usuarios/:id                   -> UsuarioDetalle
   PATCH  /usuarios/:id                   UsuarioEdicion -> UsuarioDetalle
   POST   /usuarios/:id/restablecer       -> 202 { ok } (manda el correo para restablecer la contraseña) */
import { Hono } from "hono";
import { z } from "zod";
import { CedulaSchema, ESTADOS_USUARIO, NIVELES_ACADEMICOS, NIVELES_ELEGIBLES, NOMBRE_MAX } from "@kiron/shared";
import { v } from "../../lib/http";
import { detalleUsuario, editarUsuario, listarUsuarios, restablecerUsuario, type OpcionesUsuarios } from "./service";

const UsuariosQuery = z.object({
  buscar: z.string().trim().max(120).optional(),
  nivel: z.enum(NIVELES_ACADEMICOS).optional(),
  estado: z.enum(ESTADOS_USUARIO).optional(),
  pagina: z.coerce.number().int().min(1).max(10_000).optional(),
});

/* UUID de Supabase o id de demo. */
const CuentaParam = z.object({ id: z.string().regex(/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|demo-\d{1,6})$/i) });

const EdicionBody = z.object({
  nombre: z.string().trim().min(1).max(NOMBRE_MAX),
  cedula: CedulaSchema,
  nivel: z.enum(NIVELES_ELEGIBLES),
});

export const usuariosAdmin = (o: OpcionesUsuarios = {}) =>
  new Hono()
    .get("/usuarios", v("query", UsuariosQuery), async (c) => c.json(await listarUsuarios(c.req.valid("query"), o)))
    .get("/usuarios/:id", v("param", CuentaParam), async (c) => c.json(await detalleUsuario(c.req.valid("param").id, o)))
    .patch("/usuarios/:id", v("param", CuentaParam), v("json", EdicionBody), async (c) => {
      const d = c.req.valid("json");
      return c.json(await editarUsuario(c.req.valid("param").id, { nombre: d.nombre, cedula: d.cedula ?? null, nivel: d.nivel }, o));
    })
    .post("/usuarios/:id/restablecer", v("param", CuentaParam), async (c) => {
      await restablecerUsuario(c.req.valid("param").id, o);
      return c.json({ ok: true }, 202);
    });
