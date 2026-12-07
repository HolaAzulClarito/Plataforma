/* Modo de autenticación de la web (VITE_AUTH_MODE), igual que AUTH_MODE de la API:
   - demo (por defecto): rol simulado en X-Demo-Role (ADR-003). Sin cambios respecto a la Etapa 1.
   - supabase: sesión real en cookies httpOnly contra /api/auth/* (Etapa 2). La web y la API deben compartir origen
     (proxy de Vite en local, rewrite de /api/* en Render, mismo servidor en producción): las cookies no viajan entre sitios.
   Se lee en cada llamada (no al importar) para que las pruebas puedan cambiarlo con vi.stubEnv. */
export type AuthMode = "demo" | "supabase";

export const authMode = (): AuthMode => (import.meta.env.VITE_AUTH_MODE === "supabase" ? "supabase" : "demo");
export const esAuthReal = (): boolean => authMode() === "supabase";

/* Con sesión real, la API rechaza a los administradores hasta que exista el doble factor ([FALTA DATO] proveedor de 2FA;
   decisión del 07/12/2026: se mantiene bloqueado). Lo muestran AdminLoginReal, RequireRole y el administrador. */
export const ADMIN_SIN_2FA = "El acceso del equipo requiere doble factor y todavía no está disponible en esta versión.";
