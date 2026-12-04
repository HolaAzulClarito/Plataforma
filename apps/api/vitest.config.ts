import { defineConfig } from "vitest/config";

/* NODE_ENV explícito: la API no arranca sin él (src/env.ts). */
export default defineConfig({
  test: {
    env: { NODE_ENV: "test" },
  },
});
