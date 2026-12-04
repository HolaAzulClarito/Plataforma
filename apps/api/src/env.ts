import { z } from "zod";

/* Variables de entorno validadas al arrancar. Si falta una obligatoria o un valor no es válido, el proceso no arranca.
   Ningún mensaje de error incluye el valor recibido: solo el nombre de la variable. */

/* El hosting (Render, el servidor de producción) puede definir una variable vacía: se trata igual que si no existiera. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

export const MARCAS = ["kiron", "petspharma", "vetspharma"] as const;

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(8787),
    /* Sin valor, Node escucha en todas las interfaces (IPv4 e IPv6), que es lo que piden Render y el proxy de Vite. */
    HOST: optional(z.string()),
    /* Orígenes separados por coma; admite * en el host (ver lib/origins.ts). */
    ALLOWED_ORIGINS: z
      .string()
      .default("http://localhost:5173")
      .transform((v) => v.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean)),
    /* Postgres de Supabase (ADR-007). Sin valor, la API usa el store en memoria de ADR-003.
       En la API: cadena del pooler en modo transacción (puerto 6543). Los scripts de migración usan la conexión directa (5432). */
    DATABASE_URL: optional(
      z
        .string()
        .url()
        .refine((u) => /^postgres(ql)?:\/\//.test(u), "Debe empezar con postgres:// o postgresql://"),
    ),
    /* Supabase Auth y administración de cuentas (Etapa 2). Solo servidor: nunca con prefijo VITE_ ni NEXT_PUBLIC_. */
    SUPABASE_URL: optional(z.string().url().refine((u) => u.startsWith("https://") || u.startsWith("http://localhost") || u.startsWith("http://127.0.0.1"), "Debe usar https")),
    SUPABASE_SERVICE_ROLE_KEY: optional(z.string().min(20)),
    /* demo = rol simulado en X-Demo-Role (ADR-003). supabase = sesión real (Etapa 2, todavía no implementada). */
    AUTH_MODE: z.enum(["demo", "supabase"]).default("demo"),
    /* Marca que atiende esta API. Esta plataforma es la de Kirón. */
    MARCA: z.enum(MARCAS).default("kiron"),
  })
  .superRefine((e, ctx) => {
    /* SUPABASE_URL y la llave service_role van juntas. */
    if (!!e.SUPABASE_URL !== !!e.SUPABASE_SERVICE_ROLE_KEY) {
      ctx.addIssue({ code: "custom", path: [e.SUPABASE_URL ? "SUPABASE_SERVICE_ROLE_KEY" : "SUPABASE_URL"], message: "SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY se definen juntas" });
    }
    /* El login real llega en la Etapa 2. Hasta entonces, pedir AUTH_MODE=supabase dejaría la API con el rol simulado
       creyendo que tiene sesión real: se rechaza al arrancar. */
    if (e.AUTH_MODE === "supabase") {
      ctx.addIssue({ code: "custom", path: ["AUTH_MODE"], message: "AUTH_MODE=supabase todavía no está disponible (Etapa 2)" });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

/* Lanza un error que nombra las variables inválidas, sin sus valores. */
export const parseEnv = (source: Record<string, string | undefined>): Env => {
  const r = EnvSchema.safeParse(source);
  if (r.success) return r.data;
  const detalle = r.error.issues.map((i) => `${i.path.join(".") || "env"}: ${i.message}`).join("; ");
  throw new Error(`Variables de entorno inválidas. ${detalle}`);
};

export const env = parseEnv(process.env);
