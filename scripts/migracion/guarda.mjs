/* Guarda de los scripts de migración (decisión del 07/12/2026): por defecto solo corren contra el proyecto de PRUEBAS de
   Supabase y con correos de prueba (.test, RFC 2606). Para cualquier otro proyecto exigen --produccion=<ref> igual al ref
   de la conexión. Ningún mensaje incluye URLs, credenciales ni correos: solo refs (que no son secretos) y conteos. */

import { URL } from "node:url";

/* Proyecto de pruebas de Supabase (no es secreto: es el identificador público del proyecto). */
export const REF_PRUEBAS = "ltosuaoejbmkqpcerjli";
export const SUFIJO_PRUEBAS = ".test";

export class GuardaError extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "GuardaError";
  }
}

const REF_RE = /^[a-z0-9]{20}$/;

/* https://<ref>.supabase.co -> ref. null si no es una URL de proyecto de Supabase. */
export function refDeSupabaseUrl(url) {
  try {
    const m = /^([a-z0-9]+)\.supabase\.co$/.exec(new URL(url).hostname);
    return m && REF_RE.test(m[1]) ? m[1] : null;
  } catch {
    return null;
  }
}

/* Cadena de Postgres de Supabase -> ref. Pooler: usuario "<rol>.<ref>". Directa: host "db.<ref>.supabase.co". */
export function refDeDatabaseUrl(url) {
  try {
    const u = new URL(url);
    const host = /^db\.([a-z0-9]+)\.supabase\.co$/.exec(u.hostname);
    if (host && REF_RE.test(host[1])) return host[1];
    if (/\.pooler\.supabase\.com$/.test(u.hostname)) {
      const usuario = decodeURIComponent(u.username);
      const ref = usuario.slice(usuario.lastIndexOf(".") + 1);
      return usuario.includes(".") && REF_RE.test(ref) ? ref : null;
    }
    return null;
  } catch {
    return null;
  }
}

/* Decide si el script puede correr. databaseUrl es obligatoria; supabaseUrl, si se da, debe ser del mismo proyecto.
   Devuelve { modo: "pruebas" | "produccion", ref } o lanza GuardaError. */
export function verificarProyecto({ databaseUrl, supabaseUrl, produccion = null }) {
  if (!databaseUrl) throw new GuardaError("Falta DATABASE_URL.");
  const ref = refDeDatabaseUrl(databaseUrl);
  if (!ref) throw new GuardaError("No se pudo identificar el proyecto de Supabase en DATABASE_URL; el script solo corre contra proyectos de Supabase.");
  if (supabaseUrl !== undefined) {
    const refAuth = refDeSupabaseUrl(supabaseUrl ?? "");
    if (!refAuth) throw new GuardaError("No se pudo identificar el proyecto de Supabase en SUPABASE_URL.");
    if (refAuth !== ref) throw new GuardaError(`DATABASE_URL (${ref}) y SUPABASE_URL (${refAuth}) son de proyectos distintos.`);
  }
  if (produccion !== null && produccion !== undefined) {
    if (produccion !== ref) throw new GuardaError(`--produccion=${produccion || "(vacío)"} no coincide con el proyecto de la conexión (${ref}).`);
    return { modo: "produccion", ref };
  }
  if (ref !== REF_PRUEBAS) {
    throw new GuardaError(`El proyecto ${ref} no es el de pruebas (${REF_PRUEBAS}). Para otro proyecto usa --produccion=${ref}.`);
  }
  return { modo: "pruebas", ref };
}

export const esCorreoDePrueba = (correo) => typeof correo === "string" && correo.trim().toLowerCase().endsWith(SUFIJO_PRUEBAS);

/* En modo pruebas, todos los correos deben ser .test. Lanza con el conteo (nunca los correos). */
export function verificarCorreos(correos, modo, origen = "los datos") {
  if (modo !== "pruebas") return;
  let fuera = 0;
  for (const c of correos) if (c !== null && c !== undefined && c !== "" && !esCorreoDePrueba(c)) fuera++;
  if (fuera) {
    throw new GuardaError(`${fuera} correo(s) de ${origen} no terminan en ${SUFIJO_PRUEBAS}: en el proyecto de pruebas solo se cargan datos ficticios.`);
  }
}

/* --clave=valor de la línea de comandos. null si no viene. */
export const opcion = (args, nombre) => {
  const a = args.find((x) => x.startsWith(`--${nombre}=`));
  return a === undefined ? null : a.slice(nombre.length + 3);
};
