/* Completar el perfil del médico (Etapa 2, Bloque 8). Contrato: PATCH /api/me/perfil PerfilBody -> 200 SesionInfo.
   Solo existe con AUTH_MODE=supabase. Escribe en public.perfiles como kiron_api, que solo puede cambiar nombre, cédula,
   nivel, perfil_completo, actualizado_en (20261204000200_auth_kiron_api.sql), teléfono y foto (20261231000000); el rol
   nunca se toca aquí.

   El perfil queda completo cuando tiene nombre (la cédula y las siglas son opcionales). Si no lo tiene, es obligatorio,
   porque sin nombre no se descarga la constancia. El nombre se captura una sola vez (K-33, 21/12/2026): si el perfil ya
   lo tiene, el que venga en la petición se ignora; los cambios los hace el administrador. */
import { sql } from "drizzle-orm";
import { AUTH_MENSAJES, datosPendientes, type PerfilDatos, type PerfilVista } from "@kiron/shared";
import { env, type Env } from "../../env";
import { withDb } from "../../lib/db";
import { HttpError } from "../../lib/http";
import type { SesionActual } from "../../lib/session";
import { invalidarCachePersonas } from "../academia/personas";
import { almacenAvataresSupabase, esRutaDelBucket, leerFotoPerfil, rutaFoto, urlFoto, type AlmacenAvatares } from "./avatares";

type Marca = Env["MARCA"];

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

const esColumnaFaltante = (err: unknown): boolean => {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "42703" || e?.cause?.code === "42703";
};

type FilaSesionPerfil = {
  rol: SesionActual["rol"];
  perfil_completo: boolean;
  nombre: string | null;
  foto: string | null;
  telefono: string | null;
};

const aSesion = (cuentaId: string, p: FilaSesionPerfil): SesionActual => {
  const pendientes = datosPendientes(p);
  return {
    cuentaId,
    rol: p.rol,
    perfilCompleto: p.perfil_completo,
    nombre: p.nombre,
    ...(p.foto ? { foto: p.foto } : {}),
    ...(pendientes.length ? { pendientes } : {}),
  };
};

export async function completarPerfil(cuentaId: string, datos: PerfilDatos, marca: Marca = env.MARCA): Promise<SesionActual> {
  const [p] = await withDb(async (db) => {
    try {
      return filas<FilaSesionPerfil>(
        await db.execute(sql`
          update public.perfiles
             set nombre = case
                   when not nombre_confirmado or nullif(btrim(nombre), '') is null
                     then coalesce(nullif(btrim(${datos.nombre ?? null}::text), ''), nombre)
                   else nombre
                 end,
                 cedula = ${datos.cedula},
                 nivel = coalesce(${datos.nivel ?? null}::text, nivel),
                 siglas = case when ${datos.siglas !== undefined} then ${datos.siglas ?? null}::text else siglas end,
                 telefono = case when ${datos.telefono !== undefined} then ${datos.telefono ?? null}::text else telefono end,
                 perfil_completo = true,
                 nombre_confirmado = true
           where cuenta_id = ${cuentaId} and marca = ${marca}
             and coalesce(nullif(btrim(nombre), ''), nullif(btrim(${datos.nombre ?? null}::text), '')) is not null
          returning rol, perfil_completo, nombre, foto, telefono`),
      );
    } catch (err) {
      if (!esColumnaFaltante(err)) throw err;
      return filas<FilaSesionPerfil>(
        await db.execute(sql`
          update public.perfiles
             set nombre = coalesce(nullif(btrim(nombre), ''), ${datos.nombre ?? null}::text),
                 cedula = ${datos.cedula},
                 nivel = coalesce(${datos.nivel ?? null}::text, nivel),
                 siglas = case when ${datos.siglas !== undefined} then ${datos.siglas ?? null}::text else siglas end,
                 telefono = case when ${datos.telefono !== undefined} then ${datos.telefono ?? null}::text else telefono end,
                 perfil_completo = true
           where cuenta_id = ${cuentaId} and marca = ${marca}
             and coalesce(nullif(btrim(nombre), ''), ${datos.nombre ?? null}::text) is not null
          returning rol, perfil_completo, nombre, foto, telefono`),
      );
    }
  });
  if (p) {
    invalidarCachePersonas(cuentaId);
    return aSesion(cuentaId, p);
  }
  /* No se actualizó: o falta el nombre, o el perfil ya no existe (cuenta borrada entre la sesión y esta petición). */
  const [existe] = await withDb(async (db) =>
    filas<{ n: number }>(await db.execute(sql`select 1 as n from public.perfiles where cuenta_id = ${cuentaId} and marca = ${marca}`)),
  );
  if (existe) throw new HttpError(400, "Datos inválidos", { campos: ["nombre"] });
  throw new HttpError(401, AUTH_MENSAJES.sinSesion);
}

/* Confirmación de nombre en el primer acceso (K-11): solo aplica una vez cuando nombre_confirmado = false o aún no hay
   nombre. Guarda el nombre normalizado, marca nombre_confirmado = true y bloquea futuras ediciones (K-33). */
export async function confirmarNombre(cuentaId: string, nombre: string, marca: Marca = env.MARCA): Promise<SesionActual> {
  const limpio = nombre.replace(/\s+/g, " ").trim();
  if (!limpio) throw new HttpError(400, "Datos inválidos", { campos: ["nombre"] });
  const [p] = await withDb(async (db) => {
    try {
      return filas<FilaSesionPerfil>(
        await db.execute(sql`
          update public.perfiles
             set nombre = ${limpio},
                 nombre_confirmado = true,
                 perfil_completo = true
           where cuenta_id = ${cuentaId} and marca = ${marca}
             and (not nombre_confirmado or nullif(btrim(nombre), '') is null)
          returning rol, perfil_completo, nombre, foto, telefono`),
      );
    } catch (err) {
      if (!esColumnaFaltante(err)) throw err;
      return filas<FilaSesionPerfil>(
        await db.execute(sql`
          update public.perfiles
             set nombre = ${limpio},
                 perfil_completo = true
           where cuenta_id = ${cuentaId} and marca = ${marca}
             and nullif(btrim(nombre), '') is null
          returning rol, perfil_completo, nombre, foto, telefono`),
      );
    }
  });
  if (p) {
    invalidarCachePersonas(cuentaId);
    return aSesion(cuentaId, p);
  }
  const [existe] = await withDb(async (db) =>
    filas<{ n: number }>(await db.execute(sql`select 1 as n from public.perfiles where cuenta_id = ${cuentaId} and marca = ${marca}`)),
  );
  if (existe) throw new HttpError(409, AUTH_MENSAJES.nombreYaConfirmado);
  throw new HttpError(401, AUTH_MENSAJES.sinSesion);
}

/* Alta del perfil de una cuenta nueva (registro desde la plataforma). Va por public.registrar_perfil: kiron_api no puede
   insertar en perfiles directamente ni elegir el rol (siempre mvz). No toca un perfil que ya exista. Devuelve true si
   lo creó. Sin datos (null) crea un perfil incompleto: se completa en Mi perfil. */
export interface DatosAlta {
  nombre: string | null;
  cedula: string | null;
  nivel?: PerfilDatos["nivel"] | "sin_dato";
  siglas?: string | null;
  privacidadAceptada: boolean;
}

export async function registrarPerfil(cuentaId: string, datos: DatosAlta, marca: Marca = env.MARCA): Promise<boolean> {
  const [r] = await withDb(async (db) =>
    filas<{ creado: boolean }>(
      await db.execute(
        sql`select public.registrar_perfil(${cuentaId}::uuid, ${marca}, ${datos.nombre}, ${datos.cedula}, ${datos.nivel ?? "sin_dato"}, ${datos.privacidadAceptada}, ${datos.siglas ?? null}::text) as creado`,
      ),
    ),
  );
  return r?.creado === true;
}

/* ---------- Mi perfil: lectura, teléfono y foto (15/12/2026) ---------- */

const sinPerfil = () => new HttpError(401, AUTH_MENSAJES.sinSesion);

export async function leerPerfil(cuentaId: string, marca: Marca = env.MARCA, almacen = almacenAvataresSupabase()): Promise<PerfilVista> {
  type FilaVista = Omit<PerfilVista, "foto" | "confirmarNombre"> & { foto: string | null; nombre_confirmado?: boolean };
  const [p] = await withDb(async (db) => {
    try {
      return filas<FilaVista>(
        await db.execute(sql`
          select nombre, cedula, nivel, siglas, telefono, foto, nombre_confirmado
            from public.perfiles
           where cuenta_id = ${cuentaId} and marca = ${marca}`),
      );
    } catch (err) {
      if (!esColumnaFaltante(err)) throw err;
      return filas<FilaVista>(
        await db.execute(sql`
          select nombre, cedula, nivel, siglas, telefono, foto
            from public.perfiles
           where cuenta_id = ${cuentaId} and marca = ${marca}`),
      );
    }
  });
  if (!p) throw sinPerfil();
  return {
    nombre: p.nombre,
    cedula: p.cedula,
    nivel: p.nivel,
    siglas: p.siglas,
    telefono: p.telefono,
    foto: urlFoto(p.foto, almacen),
    ...(p.nombre_confirmado === false ? { confirmarNombre: true } : {}),
  };
}

const fotoActual = async (cuentaId: string, marca: Marca): Promise<string | null> => {
  const [p] = await withDb(async (db) =>
    filas<{ foto: string | null }>(await db.execute(sql`select foto from public.perfiles where cuenta_id = ${cuentaId} and marca = ${marca}`)),
  );
  if (!p) throw sinPerfil();
  return p.foto;
};

const escribirFoto = async (cuentaId: string, marca: Marca, foto: string | null): Promise<void> => {
  await withDb(async (db) => db.execute(sql`update public.perfiles set foto = ${foto} where cuenta_id = ${cuentaId} and marca = ${marca}`));
};

/* Sin Storage configurado (pruebas, entorno local) la foto va en la base como data URL; el navegador ya la reduce a ~400 px. */
const FOTO_EN_LINEA_MAX = 300_000;

export async function guardarFoto(
  cuentaId: string,
  dataUrl: string,
  marca: Marca = env.MARCA,
  almacen: AlmacenAvatares | null = almacenAvataresSupabase(),
): Promise<string | null> {
  const f = leerFotoPerfil(dataUrl);
  const anterior = await fotoActual(cuentaId, marca);
  if (almacen) {
    const ruta = rutaFoto(marca, cuentaId, f.tipo);
    await almacen.subir(ruta, f);
    try {
      await escribirFoto(cuentaId, marca, ruta);
    } catch (e) {
      await almacen.borrar(ruta);
      throw e;
    }
    if (anterior && esRutaDelBucket(anterior)) await almacen.borrar(anterior);
    return almacen.url(ruta);
  }
  if (dataUrl.length > FOTO_EN_LINEA_MAX) throw new HttpError(400, AUTH_MENSAJES.fotoInvalida);
  await escribirFoto(cuentaId, marca, dataUrl);
  return dataUrl;
}

export async function quitarFoto(cuentaId: string, marca: Marca = env.MARCA, almacen: AlmacenAvatares | null = almacenAvataresSupabase()): Promise<void> {
  const anterior = await fotoActual(cuentaId, marca);
  if (!anterior) return;
  await escribirFoto(cuentaId, marca, null);
  if (almacen && esRutaDelBucket(anterior)) await almacen.borrar(anterior);
}
