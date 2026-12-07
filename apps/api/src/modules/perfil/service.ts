/* Completar el perfil del médico (Etapa 2, Bloque 8). Contrato: PATCH /api/me/perfil PerfilBody -> 200 SesionInfo.
   Solo existe con AUTH_MODE=supabase. Escribe en public.perfiles como kiron_api, que solo puede cambiar nombre, cédula,
   nivel, perfil_completo y actualizado_en (20261204000200_auth_kiron_api.sql); el rol nunca se toca aquí.

   El perfil queda completo cuando tiene nombre y nivel (la cédula es opcional: puede estar en trámite). El nombre puede
   omitirse si el perfil ya lo tiene; si no lo tiene, es obligatorio, porque sin nombre no se descarga la constancia. */
import { sql } from "drizzle-orm";
import { AUTH_MENSAJES, type PerfilDatos } from "@kiron/shared";
import { env, type Env } from "../../env";
import { withDb } from "../../lib/db";
import { HttpError } from "../../lib/http";
import type { SesionActual } from "../../lib/session";

type Marca = Env["MARCA"];

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

export async function completarPerfil(cuentaId: string, datos: PerfilDatos, marca: Marca = env.MARCA): Promise<SesionActual> {
  const [p] = await withDb(async (db) =>
    filas<{ rol: SesionActual["rol"]; perfil_completo: boolean; nombre: string | null }>(
      await db.execute(sql`
        update public.perfiles
           set nombre = coalesce(${datos.nombre ?? null}::text, nombre),
               cedula = ${datos.cedula},
               nivel = ${datos.nivel},
               perfil_completo = true
         where cuenta_id = ${cuentaId} and marca = ${marca}
           and coalesce(${datos.nombre ?? null}::text, nombre) is not null
        returning rol, perfil_completo, nombre`),
    ),
  );
  if (p) return { cuentaId, rol: p.rol, perfilCompleto: p.perfil_completo, nombre: p.nombre };
  /* No se actualizó: o falta el nombre, o el perfil ya no existe (cuenta borrada entre la sesión y esta petición). */
  const [existe] = await withDb(async (db) =>
    filas<{ n: number }>(await db.execute(sql`select 1 as n from public.perfiles where cuenta_id = ${cuentaId} and marca = ${marca}`)),
  );
  if (existe) throw new HttpError(400, "Datos inválidos", { campos: ["nombre"] });
  throw new HttpError(401, AUTH_MENSAJES.sinSesion);
}

/* Alta del perfil de una cuenta nueva (registro desde la plataforma). Va por public.registrar_perfil: kiron_api no puede
   insertar en perfiles directamente ni elegir el rol (siempre mvz). No toca un perfil que ya exista. Devuelve true si
   lo creó. Sin datos (null) crea un perfil incompleto: se completa en Mi perfil. */
export interface DatosAlta {
  nombre: string | null;
  cedula: string | null;
  nivel: PerfilDatos["nivel"] | "sin_dato";
  privacidadAceptada: boolean;
}

export async function registrarPerfil(cuentaId: string, datos: DatosAlta, marca: Marca = env.MARCA): Promise<boolean> {
  const [r] = await withDb(async (db) =>
    filas<{ creado: boolean }>(
      await db.execute(
        sql`select public.registrar_perfil(${cuentaId}::uuid, ${marca}, ${datos.nombre}, ${datos.cedula}, ${datos.nivel}, ${datos.privacidadAceptada}) as creado`,
      ),
    ),
  );
  return r?.creado === true;
}
