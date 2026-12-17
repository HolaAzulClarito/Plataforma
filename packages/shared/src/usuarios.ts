/* Panel de usuarios del administrador (/api/admin/usuarios). Con Supabase lee public.perfiles y auth.users por las
   funciones de 20261216000000_admin_usuarios.sql; en demo, los alumnos de ejemplo del store. */
import type { NivelAcademico } from "./perfil";

/* medicos = solo rol mvz (vista Usuarios); admin = solo administradores (vista Administradores). */
export const ESTADOS_USUARIO = ["todos", "medicos", "activos", "sin_acceso", "wp_pendiente", "perfil_incompleto", "admin"] as const;
export type EstadoUsuario = (typeof ESTADOS_USUARIO)[number];

/* Cuentas por página en el panel de Usuarios: una petición por página. */
export const USUARIOS_POR_PAGINA = 50;

export interface UsuarioFila {
  /* Id de la cuenta (UUID de Supabase; en demo, "demo-N"). */
  cuentaId: string;
  correo: string;
  nombre: string | null;
  cedula: string | null;
  nivel: NivelAcademico;
  /* Siglas que escribió la persona (MVZ, PMVZ…); es lo que se muestra como Nivel. */
  siglas: string | null;
  rol: "mvz" | "admin";
  perfilCompleto: boolean;
  /* wordpress: vino en la exportación; plataforma: se registró aquí o lo dio de alta el equipo. */
  origen: "wordpress" | "plataforma";
  /* DD/MM/AAAA. En cuentas de WordPress, la fecha de registro original. */
  registro: string | null;
  ultimoAcceso: string | null;
  /* Trae contraseña de WordPress que todavía no ha usado para entrar. */
  wpPendiente: boolean;
}

export interface UsuariosResumen {
  total: number;
  activos: number;
  wpPendiente: number;
  perfilIncompleto: number;
  admins: number;
  wordpress: number;
}

export interface UsuariosPagina {
  filas: UsuarioFila[];
  total: number;
  pagina: number;
  porPagina: number;
  resumen: UsuariosResumen;
  /* true = datos de ejemplo (sin base de datos). */
  demo: boolean;
}

export interface UsuarioDetalle extends UsuarioFila {
  ocupacionOriginal: string | null;
  ciudad: string | null;
  estado: string | null;
  pais: string | null;
  certificados: number;
  webinars: number;
}

/* Lo que el administrador puede corregir. El rol no se cambia desde aquí. */
export interface UsuarioEdicion {
  nombre: string;
  cedula: string | null;
  nivel?: NivelAcademico;
  siglas?: string | null;
  /* Correo y contraseña los cambia el administrador directamente, sin mandar correos. Vacíos = no cambian. */
  correo?: string;
  password?: string;
}

/* POST /api/admin/usuarios. La contraseña la asigna el administrador y no se manda ningún correo. */
export interface AltaUsuario {
  nombre: string;
  correo: string;
  password: string;
  cedula?: string | null;
  siglas?: string | null;
}
/* vinculado: el correo ya tenía cuenta en otra marca; se le da acceso a Kirón y conserva su contraseña. */
export interface AltaUsuarioRespuesta {
  resultado: "creado" | "vinculado";
}

/* POST /api/admin/usuarios/administradores. Como un registro normal: si el correo no tiene cuenta, se crea con esa
   contraseña (obligatoria en ese caso); si ya está registrado, se le dan permisos de administrador y conserva la suya. */
export interface AltaAdministrador {
  /* Opcional: el formulario pide solo correo y contraseña; el nombre se corrige después en Editar. */
  nombre?: string;
  correo: string;
  password?: string;
}
export type ResultadoAltaAdmin = "creado" | "promovido" | "ya_era_admin";
export interface AltaAdministradorRespuesta {
  resultado: ResultadoAltaAdmin;
}

/* DELETE /api/admin/usuarios/:id. cuentaBorrada: también se borró la cuenta (no le quedaban perfiles en otras marcas). */
export interface EliminarUsuarioRespuesta {
  cuentaBorrada: boolean;
}
