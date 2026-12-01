/* Empaqueta la API en dist/server.mjs (incluye @kiron/shared y los JSON semilla) para correr en producción con
   `node dist/server.mjs`, sin tsx ni TypeScript en el servidor. */
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/server.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: true,
  /* Algunas dependencias CJS usan require(); en un bundle ESM hay que proveerlo. */
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: "info",
});
