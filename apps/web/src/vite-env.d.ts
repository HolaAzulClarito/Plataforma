/// <reference types="vite/client" />

interface ImportMetaEnv {
  /* Origen de la API (sin /api ni barra final). Vacío = mismo dominio. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
