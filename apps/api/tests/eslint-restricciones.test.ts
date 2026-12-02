/* La regla no-restricted-imports de eslint.config.js impide que el código del navegador (apps/web) o el compartido
   (packages/shared) importe clientes de base de datos, la llave service_role o código de la API. */
import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";
import { join } from "node:path";
import { ROOT } from "./db/pglite";

const eslint = new ESLint({ cwd: ROOT });

const errores = async (code: string, filePath: string) => {
  const [r] = await eslint.lintText(code, { filePath: join(ROOT, filePath) });
  return r!.messages.filter((m) => m.ruleId === "no-restricted-imports").length;
};

const PROHIBIDOS = [
  `import postgres from "postgres";`,
  `import { drizzle } from "drizzle-orm/postgres-js";`,
  `import { eq } from "drizzle-orm";`,
  `import { createClient } from "@supabase/supabase-js";`,
  `import bcrypt from "bcryptjs";`,
  `import { getDb } from "../../api/src/lib/db";`,
  `import { app } from "../../../apps/api/src/app";`,
];

describe("Importaciones prohibidas fuera de la API", () => {
  for (const archivo of ["apps/web/src/features/x/Prueba.tsx", "packages/shared/src/prueba.ts"]) {
    it(`bloquea clientes de servidor en ${archivo}`, async () => {
      for (const code of PROHIBIDOS) expect(await errores(`${code}\nexport {};\n`, archivo), code).toBe(1);
    }, 30_000);
  }

  it("la API sí puede importarlos y la web conserva sus imports normales", async () => {
    expect(await errores(`import postgres from "postgres";\nexport {};\n`, "apps/api/src/lib/prueba.ts")).toBe(0);
    expect(await errores(`import { apiGet } from "../lib/api";\nimport type { Product } from "@kiron/shared";\nexport {};\n`, "apps/web/src/features/Prueba.tsx")).toBe(0);
  }, 30_000);
});
