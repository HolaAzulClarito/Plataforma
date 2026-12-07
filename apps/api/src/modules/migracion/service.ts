/* Migración de la contraseña de WordPress al primer inicio de sesión (Etapa 2, Bloque 4). Port de
   servidor/iniciar-sesion-legado.ts del paquete, con SQL directo vía withDb (el esquema legado no está publicado en la
   API REST de Supabase, así que rpc() no aplica) y el cliente admin de supabase-admin.ts para updateUserById.

   Lo usa POST /api/auth/sesion (Bloque 7) cuando signInWithPassword responde invalid_credentials:
     migrada            -> segundo signInWithPassword con la misma contraseña.
     cualquier otro     -> 401 genérico (AUTH_MENSAJES.credencialesInvalidas) y cuenta el intento fallido.
   Fallas de la base o de Supabase Auth -> HttpError 503 genérico (nunca 500).

   No cambia nada del modo demo: nadie lo llama mientras AUTH_MODE=demo.
   Nunca registra el correo, la contraseña ni el hash, y el resultado no los incluye. */
import { sql } from "drizzle-orm";
import { env, type Env } from "../../env";
import { withDb } from "../../lib/db";
import { registrarFallaAuth } from "../../lib/diagnostico";
import { HttpError } from "../../lib/http";
import { getSupabaseAdmin } from "../../lib/supabase-admin";
import { verificarPasswordWordPress } from "./password-wordpress";

type Marca = Env["MARCA"];

export type ResultadoMigracion =
  | { estado: "migrada"; cuentaId: string; marcaOrigen: Marca }
  /* No hay contraseña de WordPress pendiente para ese correo (nunca existió, ya se migró o se anonimizó: H-024). */
  | { estado: "sin_legado" }
  | { estado: "no_coincide" }
  /* Hay hash y coincide, pero no se creó la cuenta en Supabase Auth (falta correr crear-cuentas.mjs). */
  | { estado: "sin_cuenta" }
  /* Coincide, pero Supabase Auth no acepta esa contraseña (más de 72 bytes o por debajo del mínimo del proyecto).
     No se marca como migrada: la persona entra con el flujo de restablecer contraseña. */
  | { estado: "fuera_de_politica" };

/* Lo único que se usa del cliente admin. En pruebas se inyecta uno simulado. */
export interface AdminAuth {
  updateUserById(id: string, atributos: { password: string }): Promise<{ error: { status?: number; code?: string } | null }>;
}

/* Límite duro de Supabase Auth (bcrypt): más de 72 bytes se rechaza siempre. El mínimo de longitud depende de la
   configuración del proyecto ([FALTA DATO]): ese lo decide Supabase y se reconoce por su código de error. */
export const SUPABASE_PASSWORD_MAX_BYTES = 72;
const CODIGOS_POLITICA = new Set(["weak_password", "validation_failed"]);

const SERVICIO_NO_DISPONIBLE = "Servicio no disponible. Intenta de nuevo en unos minutos.";

interface HashLegado {
  marca: Marca;
  wp_id: string | number;
  hash: string;
  cuenta_id: string | null;
}

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

const esErrorDePolitica = (e: { status?: number; code?: string }): boolean => (e.code ? CODIGOS_POLITICA.has(e.code) : e.status === 422);

export async function migrarPasswordLegado(
  email: string,
  password: string,
  marcaActual: Marca = env.MARCA,
  admin: AdminAuth | null = getSupabaseAdmin()?.auth.admin ?? null,
): Promise<ResultadoMigracion> {
  const hashes = await withDb(async (db) =>
    filas<HashLegado>(await db.execute(sql`select marca, wp_id, hash, cuenta_id from legado.legado_hashes_por_email(${email})`)),
  );
  if (!hashes.length) return { estado: "sin_legado" };

  /* Primero la marca de esta API. */
  hashes.sort((a, b) => Number(b.marca === marcaActual) - Number(a.marca === marcaActual));

  for (const h of hashes) {
    if (!(await verificarPasswordWordPress(password, h.hash))) continue;
    if (!h.cuenta_id) return { estado: "sin_cuenta" };
    if (Buffer.byteLength(password, "utf8") > SUPABASE_PASSWORD_MAX_BYTES) return { estado: "fuera_de_politica" };
    if (!admin) throw new HttpError(503, SERVICIO_NO_DISPONIBLE);

    let error: { status?: number; code?: string } | null;
    try {
      ({ error } = await admin.updateUserById(h.cuenta_id, { password }));
    } catch (e) {
      registrarFallaAuth("migración de contraseña no disponible", e);
      /* Red o respuesta inesperada de Supabase. Sin detalles: pueden traer datos de la petición. */
      throw new HttpError(503, SERVICIO_NO_DISPONIBLE);
    }
    if (error) {
      if (esErrorDePolitica(error)) return { estado: "fuera_de_politica" };
      registrarFallaAuth("migración de contraseña no disponible", error);
      throw new HttpError(503, SERVICIO_NO_DISPONIBLE);
    }

    /* A partir de aquí manda la contraseña de Supabase: se marcan (y se vacían) los hashes de todas las marcas del correo. */
    await withDb(async (db) => {
      await db.transaction(async (tx) => {
        for (const otra of hashes) await tx.execute(sql`select legado.legado_marcar_migrado(${otra.marca}, ${Number(otra.wp_id)})`);
      });
    });
    return { estado: "migrada", cuentaId: h.cuenta_id, marcaOrigen: h.marca };
  }
  return { estado: "no_coincide" };
}

/* Al restablecer la contraseña por correo: marca como migradas (y vacía) las contraseñas de WordPress pendientes de ese
   correo en todas las marcas. Sin esto, la contraseña vieja de WordPress volvería a entrar y migrarPasswordLegado
   pisaría la nueva. Idempotente. Falla de la base: lanza (el llamador responde 503 sin cambiar la contraseña). */
export async function descartarPasswordLegado(email: string): Promise<void> {
  await withDb(async (db) => {
    const hashes = filas<Pick<HashLegado, "marca" | "wp_id">>(await db.execute(sql`select marca, wp_id from legado.legado_hashes_por_email(${email})`));
    if (!hashes.length) return;
    await db.transaction(async (tx) => {
      for (const h of hashes) await tx.execute(sql`select legado.legado_marcar_migrado(${h.marca}, ${Number(h.wp_id)})`);
    });
  });
}
