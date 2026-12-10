/* Panel de usuarios del administrador (/api/admin/usuarios). Con Supabase lee public.perfiles y auth.users por las
   funciones de 20261216000000_admin_usuarios.sql; en demo, los alumnos de ejemplo del store. */
import type { NivelAcademico } from "./perfil";

/* medicos = solo rol mvz (vista Usuarios); admin = solo administradores (vista Administradores). */
export const ESTADOS_USUARIO = ["todos", "medicos", "activos", "sin_acceso", "wp_pendiente", "perfil_incompleto", "admin"] as const;
export type EstadoUsuario = (typeof ESTADOS_USUARIO)[number];

/* Lote de cada carga: la lista pide el siguiente al llegar al final (carga continua). */
export const USUARIOS_POR_PAGINA = 100;

export interface UsuarioFila {
  /* Id de la cuenta (UUID de Supabase; en demo, "demo-N"). */
  cuentaId: string;
  correo: string;
  nombre: string | null;
  cedula: string | null;
  nivel: NivelAcademico;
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
  nivel: NivelAcademico;
}

/* POST /api/admin/usuarios/administradores. Si el correo no tiene cuenta, se crea y se le manda el correo para crear su
   contraseña; si es de un médico, se le da el rol de administrador. */
export interface AltaAdministrador {
  nombre: string;
  correo: string;
}
export type ResultadoAltaAdmin = "creado" | "promovido" | "ya_era_admin";
export interface AltaAdministradorRespuesta {
  resultado: ResultadoAltaAdmin;
  /* Se mandó el correo para crear la contraseña (cuenta nueva). */
  correoEnviado: boolean;
}
