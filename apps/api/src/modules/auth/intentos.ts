/* Control de intentos de inicio de sesión y bloqueo temporal (H-002). Etapa 2, Bloque 5.
   Reglas confirmadas el 04/12/2026:
   - 5 intentos fallidos del mismo correo en 15 minutos bloquean el login de ese correo en esta marca.
   - Ventana deslizante: se libera sola cuando los fallidos dentro de la ventana bajan de 5. No hay tabla de bloqueos.
   - Un inicio de sesión exitoso reinicia el conteo: solo cuentan los fallidos posteriores al último éxito.

   Datos (20261202000200_perfiles_auth.sql y 20261204000200_auth_kiron_api.sql):
   - public.intentos_login guarda solo el HMAC-SHA256 del correo normalizado (LOGIN_HMAC_SECRET), nunca el correo ni la IP.
   - kiron_api inserta y lee; no borra. La limpieza va por public.limpiar_intentos_login(p_dias).

   Fallas: cualquier error de la base sale como 503 genérico de withDb (que solo registra el código). El bloqueo falla
   cerrado: si no se puede consultar, no se intenta el login. Nada aquí registra el correo, el hash ni la contraseña.
   No cambia el modo demo: nadie lo llama mientras AUTH_MODE=demo. */
import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { env, type Env } from "../../env";
import { withDb } from "../../lib/db";
import { HttpError } from "../../lib/http";

type Marca = Env["MARCA"];

export const INTENTOS_MAX = 5;
export const VENTANA_MINUTOS = 15;
/* Días que se conservan los intentos al limpiar (public.limpiar_intentos_login, por defecto 30). */
export const LIMPIEZA_DIAS = 30;

export interface EstadoBloqueo {
  bloqueado: boolean;
  /* Fallidos que cuentan ahora (dentro de la ventana y después del último éxito). */
  fallidos: number;
  /* Segundos hasta que se libera; null si no está bloqueado. */
  reintentarEn: number | null;
}

export interface OpcionesIntentos {
  marca?: Marca;
  secreto?: string;
}

const SERVICIO_NO_DISPONIBLE = "Servicio no disponible. Intenta de nuevo en unos minutos.";

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

/* HMAC-SHA256 (hex, 64 caracteres) del correo sin espacios alrededor y en minúsculas. Sin el secreto no se puede
   comparar contra una lista de correos. */
export const correoHash = (email: string, secreto: string): string => createHmac("sha256", secreto).update(email.trim().toLowerCase(), "utf8").digest("hex");

const resolver = (o: OpcionesIntentos): { marca: Marca; secreto: string } => {
  const secreto = o.secreto ?? env.LOGIN_HMAC_SECRET;
  /* Sin secreto no hay conteo confiable: se responde como servicio no disponible, sin decir qué falta. */
  if (!secreto) throw new HttpError(503, SERVICIO_NO_DISPONIBLE);
  return { marca: o.marca ?? env.MARCA, secreto };
};

/* ¿Está bloqueado este correo? Se consulta ANTES de intentar el login. */
export async function estadoBloqueo(email: string, opciones: OpcionesIntentos = {}): Promise<EstadoBloqueo> {
  const { marca, secreto } = resolver(opciones);
  const hash = correoHash(email, secreto);
  const ventana = sql`make_interval(mins => ${VENTANA_MINUTOS})`;
  const [r] = await withDb(async (db) =>
    filas<{ fallidos: number | string; segundos: number | string | null }>(
      await db.execute(sql`
        with recientes as (
          select id, creado_en, exitoso from public.intentos_login
           where marca = ${marca} and correo_hash = ${hash} and creado_en > now() - ${ventana}
        ),
        -- "Después del último éxito" se decide por id (identidad creciente): dos intentos pueden compartir marca de tiempo.
        fallidos as (
          select creado_en from recientes
           where not exitoso
             and id > coalesce((select max(id) from recientes where exitoso), 0)
           order by id desc
           limit ${INTENTOS_MAX}
        )
        select count(*)::int as fallidos,
               ceil(extract(epoch from (min(creado_en) + ${ventana} - now())))::int as segundos
          from fallidos`),
    ),
  );
  const fallidos = Number(r?.fallidos ?? 0);
  const bloqueado = fallidos >= INTENTOS_MAX;
  /* El bloqueo dura hasta que el más antiguo de los últimos 5 fallidos salga de la ventana. */
  return { bloqueado, fallidos, reintentarEn: bloqueado ? Math.max(1, Number(r?.segundos ?? 1)) : null };
}

/* Registra el resultado de un intento de login (después de intentarlo). */
export async function registrarIntento(email: string, exitoso: boolean, opciones: OpcionesIntentos = {}): Promise<void> {
  const { marca, secreto } = resolver(opciones);
  const hash = correoHash(email, secreto);
  await withDb(async (db) => {
    await db.execute(sql`insert into public.intentos_login (marca, correo_hash, exitoso) values (${marca}, ${hash}, ${exitoso})`);
  });
}

/* Borra los intentos con más de `dias` días y devuelve cuántos borró. Pensado para una tarea periódica o para llamarse
   de vez en cuando desde el login; no afecta el bloqueo, cuya ventana es de minutos. */
export async function limpiarIntentos(dias: number = LIMPIEZA_DIAS): Promise<number> {
  if (!Number.isInteger(dias) || dias < 1) throw new RangeError("dias debe ser un entero de 1 o más");
  const [r] = await withDb(async (db) => filas<{ borrados: number | string }>(await db.execute(sql`select public.limpiar_intentos_login(${dias}) as borrados`)));
  return Number(r?.borrados ?? 0);
}
