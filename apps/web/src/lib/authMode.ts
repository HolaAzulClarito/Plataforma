/* Modo de autenticación de la web (VITE_AUTH_MODE), igual que AUTH_MODE de la API:
   - demo (por defecto): rol simulado en X-Demo-Role (ADR-003). Sin cambios respecto a la Etapa 1.
   - supabase: sesión real en cookies httpOnly contra /api/auth/* (Etapa 2). La web y la API deben compartir origen
     (proxy de Vite en local, rewrite de /api/* en Render, mismo servidor en producción): las cookies no viajan entre sitios.
   Se lee en cada llamada (no al importar) para que las pruebas puedan cambiarlo con vi.stubEnv. */
import { AUTH_MENSAJES } from "@kiron/shared";

export type AuthMode = "demo" | "supabase";

export const authMode = (): AuthMode => (import.meta.env.VITE_AUTH_MODE === "supabase" ? "supabase" : "demo");
export const esAuthReal = (): boolean => authMode() === "supabase";

/* Con sesión real, la API rechaza a los administradores hasta que exista el doble factor ([FALTA DATO] proveedor de 2FA).
   Lo muestran AdminLoginReal, RequireRole y el administrador. */
export const ADMIN_SIN_2FA = AUTH_MENSAJES.adminRequiere2fa;

/* Solo pruebas (Render): VITE_ADMIN_SIN_2FA=si muestra el formulario del equipo sin doble factor. Debe coincidir con
   ADMIN_SIN_2FA=si de la API, que es la que decide: en producción la API no arranca con ese valor y responde 401. */
export const adminSin2fa = (): boolean => esAuthReal() && import.meta.env.VITE_ADMIN_SIN_2FA === "si";
export const AVISO_ADMIN_PRUEBAS = "Acceso de pruebas sin doble factor. En producción el equipo entra con doble factor.";
