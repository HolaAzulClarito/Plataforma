/// <reference types="vite/client" />

interface ImportMetaEnv {
  /* Origen de la API (sin /api ni barra final). Vacío = mismo dominio. */
  readonly VITE_API_URL?: string;
  /* demo (por defecto): rol simulado. supabase: sesión real en cookies (lib/authMode.ts). Debe coincidir con AUTH_MODE de la API. */
  readonly VITE_AUTH_MODE?: "demo" | "supabase";
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
