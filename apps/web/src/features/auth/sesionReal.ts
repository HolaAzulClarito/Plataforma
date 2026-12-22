/* Acciones de la sesión real (VITE_AUTH_MODE=supabase). Contrato en packages/shared/src/auth.ts:
   GET  /api/auth/yo        -> 200 SesionInfo | 401
   POST /api/auth/sesion    LoginBody -> 200 SesionInfo (+ cookies) | 400 | 401 genérico | 429 | 503
   POST /api/auth/recuperar RecuperarBody -> 202 { mensaje } (siempre igual)
   POST /api/auth/restablecer RestablecerBody -> 200 { mensaje } | 400 enlace o contraseña | 429 | 503
   POST /api/auth/registro  RegistroBody -> 202 { mensaje } (siempre igual) | 400 | 429 | 503
   POST /api/auth/confirmar ConfirmarBody -> 200 SesionInfo (+ cookies) | 400 enlace inválido | 429 | 503
   POST /api/auth/salir     -> 204
   PATCH /api/me/perfil     PerfilBody -> 200 SesionInfo | 400 { campos }
   GET  /api/me/perfil      -> 200 PerfilVista
   La web nunca ve tokens: viajan en cookies httpOnly. Nada aquí guarda el correo ni la contraseña. */
import {
  AUTH_MENSAJES,
  type LoginBody,
  type PerfilBody,
  type PerfilVista,
  type RecuperarResponse,
  type RegistroBody,
  type RegistroResponse,
  type RestablecerBody,
  type RestablecerResponse,
  type SesionInfo,
} from "@kiron/shared";
import { ApiError, apiGet, apiPatch, apiPost, clearApiCache } from "../../lib/api";
import { esAuthReal } from "../../lib/authMode";
import { aplicarSesion, fallaVerificacion, limpiarCuenta } from "../../state/cuenta";
import { session } from "../../state/session";
import { toast } from "../../state/toasts";

/* /api/auth/yo no existe: la API corre con AUTH_MODE=demo (o /api no llega a la API). */
export const SESION_REAL_NO_DISPONIBLE = "El servidor no tiene activado el inicio de sesión real. Avisa al equipo de soporte.";

/* Al cargar la app: ¿hay sesión? Un 401 es "sin sesión". Cualquier otra falla (404, 503, sin conexión, formato inesperado)
   deja la app sin sesión pero con el motivo visible (cuenta.error): no se disfraza de "inicia sesión" ni de "Cargando". */
export async function cargarSesion(): Promise<void> {
  try {
    aplicarSesion(await apiGet<SesionInfo>("/api/auth/yo"));
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) aplicarSesion(null);
    else if (e instanceof ApiError && e.status === 404) fallaVerificacion(SESION_REAL_NO_DISPONIBLE);
    else fallaVerificacion(mensajeDeError(e));
  }
}

export async function iniciarSesion(body: LoginBody): Promise<SesionInfo> {
  const info = await apiPost<SesionInfo>("/api/auth/sesion", body);
  /* Otra persona puede haber usado este navegador: nada del caché de la anterior debe verse. */
  clearApiCache();
  aplicarSesion(info);
  return info;
}

export async function recuperarPassword(email: string): Promise<string> {
  const r = await apiPost<RecuperarResponse>("/api/auth/recuperar", { email });
  return r?.mensaje ?? AUTH_MENSAJES.recuperacionEnviada;
}

/* La API cierra todas las sesiones de la cuenta y borra las cookies: aquí también se olvida la sesión local. */
export async function restablecerPassword(body: RestablecerBody): Promise<string> {
  const r = await apiPost<RestablecerResponse>("/api/auth/restablecer", body);
  clearApiCache();
  aplicarSesion(null);
  return r?.mensaje ?? AUTH_MENSAJES.passwordRestablecida;
}

export async function registrarCuenta(body: RegistroBody): Promise<string> {
  const r = await apiPost<RegistroResponse>("/api/auth/registro", body);
  return r?.mensaje ?? AUTH_MENSAJES.registroEnviado;
}

/* Activa la cuenta con el token del correo de alta: la API abre la sesión. */
export async function confirmarCuenta(token: string): Promise<SesionInfo> {
  const info = await apiPost<SesionInfo>("/api/auth/confirmar", { token });
  clearApiCache();
  aplicarSesion(info);
  return info;
}

/* Registro completo por primera vez (K-38): la API otorga los puntos y aquí se avisa. Va después del aviso de la pantalla
   ("Perfil actualizado"), para que este no lo tape. */
const avisarPuntosRegistro = (info: SesionInfo): void => {
  if (info.puntosRegistro)
    setTimeout(() => toast(`Registro completo: sumaste ${info.puntosRegistro} puntos en el Club MVZ.`), 0);
};

export async function completarPerfil(body: PerfilBody): Promise<SesionInfo> {
  const info = await apiPatch<SesionInfo>("/api/me/perfil", body);
  aplicarSesion(info);
  avisarPuntosRegistro(info);
  return info;
}

export async function confirmarNombrePerfil(nombre: string): Promise<SesionInfo> {
  const info = await apiPost<SesionInfo>("/api/me/perfil/confirmar-nombre", { nombre });
  aplicarSesion(info);
  avisarPuntosRegistro(info);
  return info;
}

export const leerPerfil = (signal?: AbortSignal) => apiGet<PerfilVista>("/api/me/perfil", signal);

/* "Salir" desde cualquier pantalla. Con sesión real revoca la sesión en la API (si falla, igual se cierra aquí: la API
   también borra las cookies al responder, y sin ellas no hay sesión). */
export async function cerrarSesion(): Promise<void> {
  if (esAuthReal()) {
    try {
      await apiPost("/api/auth/salir");
    } catch {
      /* Sin conexión o API caída: se cierra la sesión local de todos modos. */
    }
    clearApiCache();
    /* Primero sale de /panel o /admin (signOut quita el rol en el siguiente ciclo); si el rol se quitara antes,
       RequireRole abriría el inicio de sesión en plena salida. */
    session.signOut();
    limpiarCuenta();
    return;
  }
  session.signOut();
}

/* Mensaje para el usuario a partir de un error de la API. Los 400 de los formularios se resuelven en cada formulario. */
export const mensajeDeError = (e: unknown): string => (e instanceof ApiError ? e.message : "No pudimos conectar con el servidor.");
