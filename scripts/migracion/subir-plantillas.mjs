#!/usr/bin/env node
/**
 * Sube los diseños originales de las constancias de Kirón (decisión del 10/12/2026): imagen al bucket "constancias" y
 * fila en public.plantillas_constancia con la caja del nombre (20261222000000_plantillas_constancia.sql).
 *
 * Fuente: scripts/migracion/datos/plantillas-constancia-kiron.json, que escribe analizar-plantillas.py a partir de la
 * exportación de WordPress del 24/11/2026:
 *   - Cursos (tutor_cb_<id>): la caja del nombre del builder de Tutor (plantillas_certificado.json), relativa a la imagen.
 *   - Webinars (webinar_<id>): en WordPress el PDF se armaba con el fondo y el nombre, sin posiciones guardadas. Se detecta
 *     en cada fondo el espacio en blanco entre el encabezado ("Certificado de asistencia a") y la línea que le sigue; el
 *     nombre va centrado ahí, con el color del encabezado. Revisado a ojo en los 93 fondos el 10/12/2026.
 * Las imágenes (JPEG, lado largo de 1650 px) están en la carpeta que se pasa con --imagenes; no se suben al repositorio.
 *
 * Idempotente: vuelve a subir la imagen (upsert) y actualiza la fila. Nunca toca datos personales.
 *
 * Uso (desde la raíz; DATABASE_URL = conexión directa 5432 con el usuario postgres):
 *   DATABASE_URL=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     npm run migracion:plantillas -- --imagenes=<carpeta> [--marca=kiron] [--simular] [--produccion=<ref>]
 * Sale con 0 si todo salió bien, 1 si alguna plantilla falló y 2 si la guarda o la configuración lo impiden.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL, URL } from "node:url";
import { GuardaError, opcion, verificarProyecto } from "./guarda.mjs";

export const BUCKET = "constancias";
export const MANIFIESTO = new URL("./datos/plantillas-constancia-kiron.json", import.meta.url);

/* #000 -> #000000; minúsculas. */
export const colorHex = (c) => {
  const s = String(c ?? "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${[...s.slice(1)].map((x) => x + x).join("")}`;
  return "#1d1d1b";
};

/* Valida el manifiesto antes de escribir nada. Devuelve las filas listas para la tabla. */
export function revisarManifiesto(manifiesto, marca = "kiron") {
  const errores = [];
  const claves = new Set();
  const filas = manifiesto.map((m, i) => {
    const donde = `plantilla ${i + 1} (${m.clave ?? "sin clave"})`;
    if (!/^[a-z0-9_]{1,60}$/.test(m.clave ?? "")) errores.push(`${donde}: clave inválida`);
    if (claves.has(m.clave)) errores.push(`${donde}: clave repetida`);
    claves.add(m.clave);
    if (!["curso", "webinar"].includes(m.tipo)) errores.push(`${donde}: tipo inválido`);
    if (!new RegExp(`^${marca}/[a-z0-9_-]+\\.jpg$`).test(m.ruta ?? "")) errores.push(`${donde}: ruta inválida`);
    for (const [k, min, max] of [["x", 0, 100], ["y", 0, 100], ["w", 0.1, 100], ["tam", 4, 120], ["ancho", 100, 5000], ["alto", 100, 5000]]) {
      if (typeof m[k] !== "number" || m[k] < min || m[k] > max) errores.push(`${donde}: ${k} fuera de rango`);
    }
    return {
      marca,
      clave: m.clave,
      nombre: String(m.nombre ?? m.clave).trim().slice(0, 200) || m.clave,
      tipo: m.tipo,
      imagen_ruta: m.ruta,
      ancho: m.ancho,
      alto: m.alto,
      nombre_x: m.x,
      nombre_y: m.y,
      nombre_ancho: m.w,
      nombre_tam: m.tam,
      nombre_peso: Math.min(900, Math.max(100, Math.round((m.peso ?? 700) / 100) * 100)),
      nombre_color: colorHex(m.color),
    };
  });
  return { filas, errores };
}

export const UPSERT = `
  insert into public.plantillas_constancia
    (marca, clave, nombre, tipo, imagen_ruta, ancho, alto, nombre_x, nombre_y, nombre_ancho, nombre_tam, nombre_peso, nombre_color)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
  on conflict (marca, clave) do update set
    nombre = excluded.nombre, tipo = excluded.tipo, imagen_ruta = excluded.imagen_ruta, ancho = excluded.ancho,
    alto = excluded.alto, nombre_x = excluded.nombre_x, nombre_y = excluded.nombre_y, nombre_ancho = excluded.nombre_ancho,
    nombre_tam = excluded.nombre_tam, nombre_peso = excluded.nombre_peso, nombre_color = excluded.nombre_color`;

export const parametros = (f) => [
  f.marca, f.clave, f.nombre, f.tipo, f.imagen_ruta, f.ancho, f.alto, f.nombre_x, f.nombre_y, f.nombre_ancho, f.nombre_tam, f.nombre_peso, f.nombre_color,
];

/**
 * @param o.ejecutar (texto, params) -> filas
 * @param o.subir    (ruta, bytes) -> Promise<void>; null = no sube imágenes (simulación o pruebas sin Storage)
 * @param o.leer     ruta -> bytes de la imagen
 */
export async function subirPlantillas({ filas, ejecutar, subir, leer, log = console.log, logError = console.error }) {
  let ok = 0;
  let errores = 0;
  for (const f of filas) {
    try {
      if (subir) await subir(f.imagen_ruta, leer(f.imagen_ruta));
      await ejecutar(UPSERT, parametros(f));
      ok++;
    } catch (e) {
      errores++;
      logError(`${f.clave}: ${e?.code ?? e?.statusCode ?? "error"}`);
    }
  }
  log(`Plantillas: ${ok} cargadas (${filas.filter((f) => f.tipo === "curso").length} de cursos y ${filas.filter((f) => f.tipo === "webinar").length} de webinars), ${errores} con error.`);
  return { ok, errores };
}

/* ---------- Línea de comandos ---------- */
async function main() {
  const args = process.argv.slice(2);
  const marca = opcion(args, "marca") ?? "kiron";
  const imagenes = opcion(args, "imagenes");
  const simular = args.includes("--simular");
  const produccion = opcion(args, "produccion");

  let filas;
  try {
    verificarProyecto({ databaseUrl: process.env.DATABASE_URL, supabaseUrl: process.env.SUPABASE_URL ?? null, produccion });
    if (!simular && !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new GuardaError("Falta SUPABASE_SERVICE_ROLE_KEY.");
    if (!imagenes || !existsSync(imagenes)) throw new GuardaError("Indica la carpeta de imágenes con --imagenes=<carpeta>.");
    const r = revisarManifiesto(JSON.parse(readFileSync(MANIFIESTO, "utf8")), marca);
    if (r.errores.length) throw new GuardaError(`El manifiesto tiene errores:\n${r.errores.join("\n")}`);
    const faltan = r.filas.filter((f) => !existsSync(join(imagenes, f.imagen_ruta)));
    if (faltan.length) throw new GuardaError(`Faltan ${faltan.length} imágenes en ${imagenes} (por ejemplo ${faltan[0].imagen_ruta}).`);
    filas = r.filas;
  } catch (e) {
    console.error(e instanceof GuardaError ? e.message : "Configuración inválida.");
    process.exit(2);
  }

  if (simular) {
    console.log(`Simulación: ${filas.length} plantillas válidas y todas sus imágenes presentes. No se subió nada.`);
    process.exit(0);
  }

  const { default: postgres } = await import("postgres");
  const { createClient } = await import("@supabase/supabase-js");
  const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
  const storage = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } }).storage;
  let codigo;
  try {
    const r = await subirPlantillas({
      filas,
      ejecutar: (texto, params) => sql.unsafe(texto, params),
      leer: (ruta) => readFileSync(join(imagenes, ruta)),
      subir: async (ruta, bytes) => {
        const { error } = await storage.from(BUCKET).upload(ruta, bytes, { contentType: "image/jpeg", upsert: true, cacheControl: "86400" });
        if (error) throw error;
      },
    });
    codigo = r.errores ? 1 : 0;
  } catch {
    console.error("Falló la conexión o una consulta (sin detalles).");
    codigo = 2;
  } finally {
    await sql.end({ timeout: 5 });
  }
  process.exit(codigo);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
