import { z } from "zod";

/* Variables de entorno validadas al arrancar. Si falta una obligatoria o un valor no es válido, el proceso no arranca.
   Ningún mensaje de error incluye el valor recibido: solo el nombre de la variable. */

/* El hosting (Render, el servidor de producción) puede definir una variable vacía: se trata igual que si no existiera. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

export const MARCAS = ["kiron", "petspharma", "vetspharma"] as const;

/* Base en esta misma máquina (Postgres local o de pruebas). Cualquier otro host cuenta como remoto. */
export const esBaseLocal = (url: string): boolean => /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);

const EnvSchema = z
  .object({
    /* Obligatoria y sin valor por defecto: un servidor que arranque sin ella no debe caer en modo desarrollo.
       npm run dev la toma de config/desarrollo.env; las pruebas, de vitest.config.ts. */
    NODE_ENV: z.enum(["development", "test", "production"], { error: "Obligatoria: development, test o production" }),
    PORT: z.coerce.number().int().positive().default(8787),
    /* Sin valor, Node escucha en todas las interfaces (IPv4 e IPv6), que es lo que piden Render y el proxy de Vite. */
    HOST: optional(z.string()),
    /* Orígenes separados por coma; admite * en el host (ver lib/origins.ts). */
    ALLOWED_ORIGINS: z
      .string()
      .default("http://localhost:5173")
      .transform((v) => v.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean)),
    /* URL pública de la web (sin barra final). El correo de recuperación regresa a <WEB_URL>/restablecer. Sin valor se
       usa el primer origen de ALLOWED_ORIGINS sin comodín (urlWeb). La dirección debe estar en Redirect URLs de Supabase. */
    WEB_URL: optional(
      z
        .string()
        .url()
        .refine((u) => u.startsWith("https://") || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u), "Debe usar https")
        .transform((u) => u.replace(/\/+$/, "")),
    ),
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
    /* Secreto del HMAC-SHA256 con que public.intentos_login guarda el correo (H-002). Solo servidor; mínimo 32 caracteres.
       Opcional con AUTH_MODE=demo; obligatoria con AUTH_MODE=supabase. Cambiarlo reinicia los conteos. */
    LOGIN_HMAC_SECRET: optional(z.string().min(32)),
    /* demo = rol simulado en X-Demo-Role (ADR-003). supabase = sesión real con cookies (Etapa 2; lib/session.ts y
       modules/auth). Con supabase son obligatorias SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL y LOGIN_HMAC_SECRET. */
    AUTH_MODE: z.enum(["demo", "supabase"]).default("demo"),
    /* Solo pruebas (Render): "si" deja entrar a los administradores sin doble factor (decisión del 07/12/2026). La API no
       arranca con "si" y NODE_ENV=production: en el servidor de Grupo Garvo el doble factor es obligatorio. */
    ADMIN_SIN_2FA: optional(z.enum(["si", "no"])).transform((v) => v ?? "no"),
    /* Marca que atiende esta API. Esta plataforma es la de Kirón. */
    MARCA: z.enum(MARCAS).default("kiron"),
  })
  .superRefine((e, ctx) => {
    /* SUPABASE_URL y la llave service_role van juntas. */
    if (!!e.SUPABASE_URL !== !!e.SUPABASE_SERVICE_ROLE_KEY) {
      ctx.addIssue({ code: "custom", path: [e.SUPABASE_URL ? "SUPABASE_SERVICE_ROLE_KEY" : "SUPABASE_URL"], message: "SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY se definen juntas" });
    }
    /* Sesión real (Etapa 2, Bloque 8): sin Supabase Auth, sin la base (perfiles e intentos) o sin el secreto del HMAC el
       login no puede funcionar. Se rechaza al arrancar en vez de fallar en cada petición. */
    if (e.AUTH_MODE === "supabase") {
      for (const k of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "DATABASE_URL", "LOGIN_HMAC_SECRET"] as const) {
        if (!e[k]) ctx.addIssue({ code: "custom", path: [k], message: "Obligatoria con AUTH_MODE=supabase" });
      }
    }
    if (e.ADMIN_SIN_2FA === "si" && e.NODE_ENV === "production") {
      ctx.addIssue({ code: "custom", path: ["ADMIN_SIN_2FA"], message: "ADMIN_SIN_2FA=si no se permite con NODE_ENV=production: el administrador exige doble factor" });
    }
    /* Guarda de seguridad: el rol simulado (X-Demo-Role) no es autenticación. En producción cualquiera podría
       declararse admin, así que la API no arranca con AUTH_MODE=demo y NODE_ENV=production. */
    if (e.NODE_ENV === "production" && e.AUTH_MODE === "demo") {
      ctx.addIssue({ code: "custom", path: ["AUTH_MODE"], message: "AUTH_MODE=demo no se permite con NODE_ENV=production" });
      if (e.DATABASE_URL && !esBaseLocal(e.DATABASE_URL)) {
        ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "Base remota con AUTH_MODE=demo en producción: los datos quedarían expuestos al rol simulado" });
      }
    }
    /* QA de seguridad 24/12/2026: fuera de desarrollo local (Render corre con NODE_ENV=test), el rol simulado tampoco
       convive con la base remota ni con la llave service_role: cualquiera con X-Demo-Role: admin escribiría en Supabase. */
    if (e.NODE_ENV === "test" && e.AUTH_MODE === "demo") {
      if (e.DATABASE_URL && !esBaseLocal(e.DATABASE_URL)) {
        ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "Base remota con AUTH_MODE=demo fuera de desarrollo: usa AUTH_MODE=supabase" });
      }
      if (e.SUPABASE_SERVICE_ROLE_KEY) {
        ctx.addIssue({ code: "custom", path: ["SUPABASE_SERVICE_ROLE_KEY"], message: "La llave service_role con AUTH_MODE=demo fuera de desarrollo: usa AUTH_MODE=supabase" });
      }
    }
  });

/* /api/demo/reset solo existe en desarrollo local con el rol simulado. */
export const demoResetHabilitado = (e: Pick<Env, "NODE_ENV" | "AUTH_MODE">): boolean => e.NODE_ENV === "development" && e.AUTH_MODE === "demo";

export type Env = z.infer<typeof EnvSchema>;

/* Web a la que regresan los enlaces de los correos: WEB_URL, o el primer origen permitido sin comodín. */
export const urlWeb = (e: Pick<Env, "WEB_URL" | "ALLOWED_ORIGINS">): string | null => e.WEB_URL ?? e.ALLOWED_ORIGINS.find((o) => !o.includes("*")) ?? null;

/* Lanza un error que nombra las variables inválidas, sin sus valores. */
export const parseEnv = (source: Record<string, string | undefined>): Env => {
  const r = EnvSchema.safeParse(source);
  if (r.success) return r.data;
  const detalle = r.error.issues.map((i) => `${i.path.join(".") || "env"}: ${i.message}`).join("; ");
  throw new Error(`Variables de entorno inválidas. ${detalle}`);
};

export const env = parseEnv(process.env);
