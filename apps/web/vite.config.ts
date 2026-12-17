import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

/* Desarrollo local:
   - npm run dev           web en VITE_AUTH_MODE=demo, /api -> API de demo en :8787 (apps/api/.env).
   - npm run dev:supabase  web en VITE_AUTH_MODE=supabase, /api -> API real en :8788 (apps/api/.env.supabase-local).
   KIRON_API_PROXY cambia el destino del proxy (no lleva prefijo VITE_: solo lo lee esta configuración, nunca el navegador). */
export default defineConfig(({ mode }) => {
  const supabase = mode === "supabase";
  const target = process.env.KIRON_API_PROXY?.trim() || (supabase ? "http://localhost:8788" : "http://localhost:8787");
  return {
    plugins: [react()],
    /* El modo supabase fija el inicio de sesión real aunque no exista apps/web/.env. */
    define: supabase ? { "import.meta.env.VITE_AUTH_MODE": JSON.stringify("supabase") } : {},
    server: {
      port: 5173,
      /* /api se reenvía a la API local de Hono: web y API comparten origen, como exige la cookie de sesión. */
      proxy: { "/api": target },
    },
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      /* Con todo el monorepo en paralelo, las pruebas de bcrypt, PGlite y pantallas completas pasan de los 5 s por defecto. */
      testTimeout: 20_000,
      /* Las pruebas no dependen de apps/web/.env.local: cada una fija su modo si lo necesita. */
      env: { VITE_AUTH_MODE: "demo", VITE_ADMIN_SIN_2FA: "" },
    },
  };
});
