/* /api/admin/usuarios (rol admin; con sesión real, además doble factor o ADMIN_SIN_2FA en pruebas).
   GET    /usuarios                       ?buscar&nivel&estado&pagina -> UsuariosPagina
   GET    /usuarios/:id                   -> UsuarioDetalle
   PATCH  /usuarios/:id                   UsuarioEdicion -> UsuarioDetalle
   POST   /usuarios                       AltaUsuario -> 201 AltaUsuarioRespuesta (409: el correo ya está registrado)
   POST   /usuarios/administradores       AltaAdministrador -> 201 AltaAdministradorRespuesta
   POST   /usuarios/:id/quitar-admin      -> UsuarioDetalle (la cuenta pasa a médico)
   DELETE /usuarios/:id                   -> 200 EliminarUsuarioRespuesta (409: tu propia cuenta o el último admin) */
import { Hono } from "hono";
import { z } from "zod";
import { CedulaSchema, EmailSchema, ESTADOS_USUARIO, PasswordNuevaSchema, SiglasSchema, NIVELES_ACADEMICOS, NIVELES_ELEGIBLES, NOMBRE_MAX } from "@kiron/shared";
import { v } from "../../lib/http";
import type { SesionVars } from "../../lib/session";
import { altaAdministrador, altaUsuario, detalleUsuario, editarUsuario, eliminarUsuario, listarUsuarios, quitarAdministrador, type OpcionesUsuarios } from "./service";

const UsuariosQuery = z.object({
  buscar: z.string().trim().max(120).optional(),
  nivel: z.enum(NIVELES_ACADEMICOS).optional(),
  estado: z.enum(ESTADOS_USUARIO).optional(),
  pagina: z.coerce.number().int().min(1).max(10_000).optional(),
});

/* UUID de Supabase o id de demo (demo-N alumnos, demo-aN administradores). */
const CuentaParam = z.object({ id: z.string().regex(/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|demo-a?\d{1,6})$/i) });

const AltaAdminBody = z.object({ nombre: z.string().trim().min(1).max(NOMBRE_MAX).optional(), correo: EmailSchema, password: PasswordNuevaSchema.optional() });

const AltaUsuarioBody = z.object({
  nombre: z.string().trim().min(1).max(NOMBRE_MAX),
  correo: EmailSchema,
  password: PasswordNuevaSchema,
  cedula: CedulaSchema.optional(),
  siglas: SiglasSchema.optional(),
});

const EdicionBody = z.object({
  nombre: z.string().trim().min(1).max(NOMBRE_MAX),
  cedula: CedulaSchema,
  nivel: z.enum(NIVELES_ELEGIBLES).optional(),
  siglas: SiglasSchema.optional(),
  correo: EmailSchema.optional(),
  password: PasswordNuevaSchema.optional(),
});

export const usuariosAdmin = (o: OpcionesUsuarios = {}) =>
  new Hono<SesionVars>()
    .post("/usuarios/administradores", v("json", AltaAdminBody), async (c) => c.json(await altaAdministrador(c.req.valid("json"), o), 201))
    .post("/usuarios", v("json", AltaUsuarioBody), async (c) => c.json(await altaUsuario(c.req.valid("json"), o), 201))
    .get("/usuarios", v("query", UsuariosQuery), async (c) => c.json(await listarUsuarios(c.req.valid("query"), o)))
    .get("/usuarios/:id", v("param", CuentaParam), async (c) => c.json(await detalleUsuario(c.req.valid("param").id, o)))
    .patch("/usuarios/:id", v("param", CuentaParam), v("json", EdicionBody), async (c) => {
      const d = c.req.valid("json");
      return c.json(await editarUsuario(c.req.valid("param").id, { nombre: d.nombre, cedula: d.cedula ?? null, nivel: d.nivel, siglas: d.siglas, correo: d.correo, password: d.password }, o));
    })
    .post("/usuarios/:id/quitar-admin", v("param", CuentaParam), async (c) =>
      c.json(await quitarAdministrador(c.req.valid("param").id, c.get("sesion")?.cuentaId ?? null, o)),
    )
    .delete("/usuarios/:id", v("param", CuentaParam), async (c) =>
      c.json(await eliminarUsuario(c.req.valid("param").id, c.get("sesion")?.cuentaId ?? null, o)),
    );
