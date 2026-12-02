import { z } from "zod";

/* Variables de entorno validadas al arrancar. Si falta una obligatoria, el proceso no arranca. */
const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(8787),
  /* Sin valor, Node escucha en todas las interfaces (IPv4 e IPv6), que es lo que piden Render y el proxy de Vite. */
  HOST: z.string().optional(),
  /* Orígenes separados por coma; admite * en el host (ver lib/origins.ts). */
  ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:5173")
    .transform((v) => v.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean)),
  /* Supabase (ADR-007, propuesto). Sin valor, la API usa el store en memoria de ADR-003. Todavía no se lee en ningún
     servicio: se valida desde ahora para que el despliegue quede listo. Usar la cadena del pooler (puerto 6543). */
  DATABASE_URL: z.string().url().optional(),
});

export const env = EnvSchema.parse(process.env);
