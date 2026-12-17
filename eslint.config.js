import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "legacy/**", "**/coverage/**", ".vercel/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    /* Código que llega al navegador (apps/web) o que comparten web y API (packages/shared): nunca importa clientes de base
       de datos, la llave service_role ni código de la API. Ver ADR-007 y ADR-008. */
    files: ["apps/web/**/*.{ts,tsx,js,jsx,mjs}", "packages/shared/**/*.{ts,tsx,js,mjs}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "postgres", message: "Solo servidor (apps/api)." },
            { name: "bcryptjs", message: "Solo servidor (apps/api)." },
            { name: "@kiron/api", message: "No importes código de la API desde web o shared." },
          ],
          patterns: [
            { group: ["drizzle-orm", "drizzle-orm/*", "@electric-sql/*"], message: "Solo servidor (apps/api)." },
            { group: ["@supabase/*"], message: "El frontend no habla con Supabase: todo pasa por la API (ADR-007)." },
            // El patrón de api/src cubre la ruta relativa desde apps/web (../../api/src/...).
            { group: ["**/apps/api", "**/apps/api/**", "**/api/src/**", "@kiron/api/*"], message: "No importes código de la API desde web o shared." },
          ],
        },
      ],
    },
  },
  {
    /* Scripts de build y utilidades en Node (sin TypeScript). */
    files: ["scripts/**/*.mjs", "apps/*/scripts/**/*.mjs"],
    languageOptions: { globals: { console: "readonly", process: "readonly", URL: "readonly", fetch: "readonly", Buffer: "readonly" } },
  },
);
