/// <reference types="vite/client" />

interface ImportMetaEnv {
  /* Origen de la API (sin /api ni barra final). Vacío = mismo dominio. */
  readonly VITE_API_URL?: string;
  /* demo (por defecto): rol simulado. supabase: sesión real en cookies (lib/authMode.ts). Debe coincidir con AUTH_MODE de la API. */
  readonly VITE_AUTH_MODE?: "demo" | "supabase";
  /* Solo pruebas: "si" muestra el acceso del equipo sin doble factor (lib/authMode.ts). */
  readonly VITE_ADMIN_SIN_2FA?: "si" | "no";
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
