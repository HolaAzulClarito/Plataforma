import { defineConfig } from "vitest/config";

/* NODE_ENV explícito: la API no arranca sin él (src/env.ts). */
export default defineConfig({
  test: {
    env: { NODE_ENV: "test" },
    /* Con todo el monorepo en paralelo, las pruebas de bcrypt, PGlite y pantallas completas pasan de los 5 s por defecto. */
    testTimeout: 20_000,
  },
});
