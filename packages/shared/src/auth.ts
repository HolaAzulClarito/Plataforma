/* Contrato de autenticación real (Etapa 2, AUTH_MODE=supabase). docs/plan-migracion-wordpress.md, sección 3.3; ADR-008.
   La API valida con estos esquemas y la web los reutiliza en sus formularios: un solo criterio en los dos lados.

   POST  /api/auth/sesion     LoginBody -> 200 SesionInfo (+ cookies httpOnly de sesión)
                              401 { error: AUTH_MENSAJES.credencialesInvalidas }  (mismo mensaje para todo: sin cuenta,
                                  contraseña que no coincide, sin contraseña de WordPress, contraseña fuera de política)
                              429 { error: AUTH_MENSAJES.demasiadosIntentos }     (H-002)
   POST  /api/auth/salir      (sin cuerpo) -> 204
   POST  /api/auth/recuperar  RecuperarBody -> 202 RecuperarResponse  (siempre igual, exista o no la cuenta)
   GET   /api/auth/yo         -> 200 SesionInfo | 401 { error: AUTH_MENSAJES.sinSesion }
   PATCH /api/me/perfil       PerfilBody -> 200 SesionInfo   (rol mvz; completa el perfil del médico migrado)

   Errores de validación: 400 { error, campos } como el resto de la API. Nombre, duración y atributos de las cookies se
   definen en el Bloque 0 (ADR de sesión); no forman parte de este contrato. */
import { z } from "zod";
import { normalizarCedula, type NivelAcademico } from "./perfil";
import type { Role } from "./types";

/* Mensajes únicos: la API los responde y la web los muestra. No distinguen si la cuenta existe. */
export const AUTH_MENSAJES = {
  credencialesInvalidas: "Correo o contraseña incorrectos",
  demasiadosIntentos: "Demasiados intentos. Intenta más tarde.",
  sinSesion: "Inicia sesión para continuar",
  sinPermiso: "No tienes permiso para esta acción",
  recuperacionEnviada: "Si el correo está registrado, te enviaremos instrucciones para restablecer tu contraseña.",
  cedulaInvalida: "La cédula debe tener solo dígitos, hasta 8",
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

/* Respuesta de POST /api/auth/sesion, GET /api/auth/yo y PATCH /api/me/perfil. El rol sale de public.perfiles. */
export const SesionInfoSchema = z.object({
  rol: z.enum(["mvz", "admin"] as const satisfies readonly Role[]),
  perfilCompleto: z.boolean(),
  nombre: z.string().max(NOMBRE_MAX).nullable(),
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

export const PerfilBodySchema = z.object({
  nombre: z.string().trim().min(1).max(NOMBRE_MAX).optional(),
  cedula: CedulaSchema,
  nivel: z.enum(NIVELES_ELEGIBLES),
});
export type PerfilBody = z.input<typeof PerfilBodySchema>;
export type PerfilDatos = z.output<typeof PerfilBodySchema>;
