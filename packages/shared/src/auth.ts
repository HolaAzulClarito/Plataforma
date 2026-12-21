/* Contrato de autenticación real (Etapa 2, AUTH_MODE=supabase). docs/plan-migracion-wordpress.md, sección 3.3; ADR-008.
   La API valida con estos esquemas y la web los reutiliza en sus formularios: un solo criterio en los dos lados.

   POST  /api/auth/sesion     LoginBody -> 200 SesionInfo (+ cookies httpOnly de sesión)
                              401 { error: AUTH_MENSAJES.credencialesInvalidas }  (mismo mensaje para todo: sin cuenta,
                                  contraseña que no coincide, sin contraseña de WordPress, contraseña fuera de política)
                              429 { error: AUTH_MENSAJES.demasiadosIntentos }     (H-002)
   POST  /api/auth/salir      (sin cuerpo) -> 204
   POST  /api/auth/recuperar  RecuperarBody -> 202 RecuperarResponse  (siempre igual, exista o no la cuenta)
   POST  /api/auth/registro   RegistroBody -> 202 RegistroResponse  (siempre igual, exista o no el correo)
   POST  /api/auth/confirmar  ConfirmarBody -> 200 SesionInfo (+ cookies) | 400 enlace inválido
   GET   /api/auth/yo         -> 200 SesionInfo | 401 { error: AUTH_MENSAJES.sinSesion }
   PATCH /api/me/perfil       PerfilBody -> 200 SesionInfo   (rol mvz; completa el perfil del médico migrado)
   POST  /api/me/perfil/confirmar-nombre ConfirmarNombreBody -> 200 SesionInfo | 409 (K-11: primer acceso)
   GET   /api/me/perfil       -> 200 PerfilVista             (datos para precargar Mi perfil)
   PUT   /api/me/perfil/foto  FotoPerfilBody -> 200 FotoPerfilRespuesta; DELETE la quita

   Errores de validación: 400 { error, campos } como el resto de la API. Nombre, duración y atributos de las cookies se
   definen en el Bloque 0 (ADR de sesión); no forman parte de este contrato. */
import { z } from "zod";
import { DATOS_PENDIENTES, normalizarCedula, normalizarTelefono, type NivelAcademico } from "./perfil";
import type { Role } from "./types";

/* Mensajes únicos: la API los responde y la web los muestra. No distinguen si la cuenta existe. */
export const AUTH_MENSAJES = {
  credencialesInvalidas: "Correo o contraseña incorrectos",
  demasiadosIntentos: "Demasiados intentos. Intenta más tarde.",
  sinSesion: "Inicia sesión para continuar",
  sinPermiso: "No tienes permiso para esta acción",
  recuperacionEnviada: "Si el correo está registrado, te enviaremos instrucciones para restablecer tu contraseña.",
  cedulaInvalida: "La cédula debe tener solo dígitos, hasta 8",
  telefonoInvalido: "Escribe tu teléfono a 10 dígitos (o con lada internacional, hasta 15).",
  fotoInvalida: "La foto debe ser una imagen JPG, PNG o WebP de hasta 1 MB.",
  enlaceInvalido: "El enlace para restablecer tu contraseña no es válido o ya venció. Pide uno nuevo.",
  passwordPolitica: "La contraseña debe tener entre 8 y 72 caracteres.",
  passwordRestablecida: "Listo. Ya puedes iniciar sesión con tu nueva contraseña.",
  /* El token ya se canjeó: hay que pedir otro enlace. */
  passwordRechazada: "No se aceptó esa contraseña. Pide un enlace nuevo y elige otra de al menos 8 caracteres.",
  /* El administrador exige doble factor (salvo ADMIN_SIN_2FA=si en pruebas). */
  adminRequiere2fa: "El acceso del equipo requiere doble factor y todavía no está disponible en esta versión.",
  /* Registro: la misma respuesta exista o no el correo (si ya existe, se mandan instrucciones para entrar). */
  registroEnviado: "Revisa tu correo: te enviamos un enlace para activar tu cuenta. Si ese correo ya estaba registrado, te enviamos instrucciones para entrar.",
  confirmacionInvalida: "El enlace para activar tu cuenta no es válido o ya venció. Si ya la activaste, inicia sesión; si no, regístrate de nuevo.",
  nombreYaConfirmado: "Tu nombre ya fue confirmado. Si hay un error, pide el cambio al administrador.",
} as const;

/* Límites. EMAIL_MAX: máximo práctico de una dirección (RFC 5321). PASSWORD_MAX solo protege al servidor de cuerpos
   enormes: no es la política de contraseñas. Las de WordPress pueden ser cortas o pasar de 72 bytes (límite de Supabase);
   esas no se rechazan aquí con 400, la API responde 401 genérico y manda a restablecer. */
export const EMAIL_MAX = 254;
export const PASSWORD_MAX = 1024;
export const NOMBRE_MAX = 120;

/* Correo: sin espacios alrededor y en minúsculas (Supabase lo guarda así). */
export const EmailSchema = z.string().trim().toLowerCase().max(EMAIL_MAX).pipe(z.email());

/* La contraseña nunca se recorta ni se transforma: un espacio también es parte de ella. */
export const PasswordSchema = z.string().min(1).max(PASSWORD_MAX);

export const LoginBodySchema = z.object({ email: EmailSchema, password: PasswordSchema });
export type LoginBody = z.input<typeof LoginBodySchema>;

export const RecuperarBodySchema = z.object({ email: EmailSchema });
export type RecuperarBody = z.input<typeof RecuperarBodySchema>;

export interface RecuperarResponse {
  mensaje: typeof AUTH_MENSAJES.recuperacionEnviada;
}

/* Política de contraseña nueva (restablecer y, después, registro). 72 bytes es el límite duro de Supabase Auth (bcrypt):
   se cuenta en bytes porque una letra acentuada ocupa dos. El mínimo de 8 es propio; el del proyecto de Supabase
   (6 por defecto) debe ser igual o menor. No se recorta ni se transforma. */
export const PASSWORD_NUEVA_MIN = 8;
export const PASSWORD_NUEVA_MAX_BYTES = 72;
/* Bytes en UTF-8 sin TextEncoder (este paquete no depende del DOM ni de Node). Un sustituto suelto cuenta 3, como U+FFFD. */
export const bytesUtf8 = (s: string): number => {
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
};
export const PasswordNuevaSchema = z
  .string()
  .min(PASSWORD_NUEVA_MIN, AUTH_MENSAJES.passwordPolitica)
  .refine((p) => bytesUtf8(p) <= PASSWORD_NUEVA_MAX_BYTES, AUTH_MENSAJES.passwordPolitica);

/* token_hash del correo de recuperación (plantilla de Supabase: {{ .TokenHash }}). Opaco: solo se acota la forma. */
export const TokenRecuperacionSchema = z.string().regex(/^[A-Za-z0-9_-]{16,256}$/);

/* POST /api/auth/restablecer -> 200 RestablecerResponse (+ borra las cookies de sesión)
                                400 { error: AUTH_MENSAJES.enlaceInvalido }  enlace inválido, vencido o ya usado
                                400 { error, campos }                         contraseña fuera de política
                                429 / 503 como el resto de /api/auth/*
   Al restablecer: se borran las contraseñas de WordPress pendientes de ese correo (no pueden volver a pisar la nueva) y
   se cierran todas las sesiones de la cuenta. La persona entra después con POST /api/auth/sesion. */
export const RestablecerBodySchema = z.object({ token: TokenRecuperacionSchema, password: PasswordNuevaSchema });
export type RestablecerBody = z.input<typeof RestablecerBodySchema>;

export interface RestablecerResponse {
  mensaje: typeof AUTH_MENSAJES.passwordRestablecida;
}

/* Respuesta de POST /api/auth/sesion, GET /api/auth/yo y PATCH /api/me/perfil. El rol sale de public.perfiles. */
export const SesionInfoSchema = z.object({
  rol: z.enum(["mvz", "admin"] as const satisfies readonly Role[]),
  perfilCompleto: z.boolean(),
  nombre: z.string().max(NOMBRE_MAX).nullable(),
  /* URL de la foto de perfil (o data URL sin almacenamiento). Solo viaja si la persona tiene foto. */
  foto: z.string().max(400_000).optional(),
  /* Datos que le faltan al perfil (datosPendientes). Solo viaja si falta alguno. */
  pendientes: z.array(z.enum(DATOS_PENDIENTES)).optional(),
  /* true cuando el usuario debe confirmar o corregir su nombre en el primer acceso (K-11). Solo viaja si es true. */
  confirmarNombre: z.boolean().optional(),
});
export type SesionInfo = z.infer<typeof SesionInfoSchema>;

/* Niveles que la persona puede elegir al completar su perfil: "sin_dato" es la ausencia de respuesta, no una opción. */
export const NIVELES_ELEGIBLES = ["medico_veterinario", "estudiante", "otro"] as const satisfies readonly NivelAcademico[];

/* Cédula opcional (puede estar en trámite): null, vacía o con espacios y guiones se normaliza con normalizarCedula. */
export const CedulaSchema = z
  .string()
  .max(40)
  .nullable()
  .transform((v, ctx) => {
    const c = normalizarCedula(v);
    if (c === "invalida") {
      ctx.addIssue({ code: "custom", message: AUTH_MENSAJES.cedulaInvalida });
      return z.NEVER;
    }
    return c;
  });

/* Teléfono opcional: undefined = no se toca; null o vacío = se borra. Espacios, guiones y paréntesis se quitan. */
export const TelefonoSchema = z
  .string()
  .max(40)
  .nullable()
  .transform((v, ctx) => {
    const t = normalizarTelefono(v);
    if (t === "invalido") {
      ctx.addIssue({ code: "custom", message: AUTH_MENSAJES.telefonoInvalido });
      return z.NEVER;
    }
    return t;
  });

/* Siglas del nivel académico (MVZ, PMVZ, EMVZ…): texto libre y opcional. undefined = no se toca; vacío = se borran. */
export const SIGLAS_MAX = 30;
export const SiglasSchema = z
  .string()
  .max(80)
  .nullable()
  .transform((v) => (v ?? "").replace(/\s+/g, " ").trim() || null)
  .refine((v) => v === null || v.length <= SIGLAS_MAX);

export const PerfilBodySchema = z.object({
  nombre: z.string().trim().min(1).max(NOMBRE_MAX).optional(),
  cedula: CedulaSchema,
  /* Dato interno: los formularios ya no lo piden (17/12/2026). */
  nivel: z.enum(NIVELES_ELEGIBLES).optional(),
  siglas: SiglasSchema.optional(),
  telefono: TelefonoSchema.optional(),
});
export type PerfilBody = z.input<typeof PerfilBodySchema>;
export type PerfilDatos = z.output<typeof PerfilBodySchema>;

/* POST /api/me/perfil/confirmar-nombre (K-11): confirma o corrige el nombre una sola vez en el primer acceso. */
export const ConfirmarNombreBodySchema = z.object({
  nombre: z.string().trim().min(1).max(NOMBRE_MAX),
});
export type ConfirmarNombreBody = z.input<typeof ConfirmarNombreBodySchema>;

/* GET /api/me/perfil -> 200 PerfilVista: lo que Mi perfil muestra precargado. foto es una URL lista para <img> o null. */
export interface PerfilVista {
  nombre: string | null;
  cedula: string | null;
  nivel: NivelAcademico;
  siglas: string | null;
  telefono: string | null;
  foto: string | null;
  /* Solo viaja en true cuando el nombre aún está pendiente de confirmación en el primer acceso (K-11). */
  confirmarNombre?: boolean;
}

/* PUT /api/me/perfil/foto FotoPerfilBody -> 200 { foto } | 400 fotoInvalida. DELETE /api/me/perfil/foto -> 200 { foto: null }.
   El navegador la recorta a cuadrado y la reduce antes de mandarla; el límite protege al servidor. */
export const FOTO_PERFIL_MAX_BYTES = 1024 * 1024;
export const FotoPerfilBodySchema = z.object({
  dataUrl: z
    .string()
    .max(Math.ceil((FOTO_PERFIL_MAX_BYTES * 4) / 3) + 64)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, AUTH_MENSAJES.fotoInvalida),
});
export type FotoPerfilBody = z.infer<typeof FotoPerfilBodySchema>;
export interface FotoPerfilRespuesta {
  foto: string | null;
}

/* POST /api/auth/registro RegistroBody -> 202 RegistroResponse  (siempre igual, exista o no el correo)
                                          400 { error, campos }   datos inválidos
                                          429 / 503 como el resto de /api/auth/*
   Crea la cuenta en Supabase Auth (pendiente de confirmar por correo) y su perfil de médico en esta marca. Si el correo
   ya tenía cuenta, no crea nada y manda el correo de restablecer contraseña. Mismos campos que Mi perfil; el aviso de
   privacidad es obligatorio (LFPDPPP) y se guarda la fecha en que se aceptó. Sin WhatsApp: no se piden datos que no
   se usan. */
export const RegistroBodySchema = z.object({
  nombre: z.string().trim().min(1).max(NOMBRE_MAX),
  email: EmailSchema,
  password: PasswordNuevaSchema,
  cedula: CedulaSchema,
  nivel: z.enum(NIVELES_ELEGIBLES).optional(),
  siglas: SiglasSchema.optional(),
  aceptaPrivacidad: z.literal(true),
});
export type RegistroBody = z.input<typeof RegistroBodySchema>;
export type RegistroDatos = z.output<typeof RegistroBodySchema>;

export interface RegistroResponse {
  mensaje: typeof AUTH_MENSAJES.registroEnviado;
}

/* POST /api/auth/confirmar ConfirmarBody -> 200 SesionInfo + cookies de sesión
                                            400 { error: AUTH_MENSAJES.confirmacionInvalida }  enlace inválido, vencido o usado
   token: el token_hash del correo de confirmación (plantilla "Confirm signup": {{ .TokenHash }}). Un solo uso. */
export const ConfirmarBodySchema = z.object({ token: TokenRecuperacionSchema });
export type ConfirmarBody = z.input<typeof ConfirmarBodySchema>;
