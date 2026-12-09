#!/usr/bin/env node
/**
 * Importa los webinars de WordPress a public.webinars (09/12/2026), en dos pasos para que una persona revise en medio:
 *
 *   1. preparar (sin conexión): cruza las carpetas que entrega Kirón con el export de WordPress y escribe una hoja de
 *      revisión (CSV) con lo que se va a cargar. Las grabaciones toman fecha, slug y ponente del export (la fecha de la
 *      entrada es la de publicación del post, no la del webinar). Si en <salida>/banners-webp hay una versión WebP de un
 *      banner (mismo nombre), se usa esa.
 *        npm run migracion:webinars -- preparar --anteriores=<carpeta> --proximos=<carpeta> --export=<carpeta> --salida=<carpeta>
 *
 *   2. cargar: lee la hoja revisada, valida TODAS las filas antes de escribir y, si todo está bien, sube cada banner al
 *      bucket "webinars" y da de alta el webinar. Un webinar que ya existe (misma marca y slug) no se toca, salvo con
 *      --actualizar. Misma guarda que los demás scripts: solo el proyecto de pruebas, salvo --produccion=<ref>.
 *        npm run migracion:webinars -- cargar --revision=<archivo.csv> [--marca=kiron] [--actualizar] [--produccion=<ref>]
 *      Variables: DATABASE_URL (conexión directa 5432, usuario postgres), SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.
 *
 * Fuentes (decisión del 09/12/2026): carpeta de anteriores (grabaciones: título, video de YouTube y banner), carpeta de
 * próximos (eventos futuros: título, descripción, fechas y banner) y webinars.csv del export. El CSV de cada carpeta se
 * busca por extensión, sin depender de su nombre, y la columna del banner se acepta con cualquiera de sus dos nombres.
 * No lee datos personales: ni usuarios ni registros.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "csv-parse/sync";
import { esGradoPonente, FACEBOOK_KIRON, limpiarGrado } from "@kiron/shared";
import { GuardaError, opcion, verificarProyecto } from "./guarda.mjs";

export const FLYER_MAX = 2 * 1024 * 1024;
export const DURACION = 90;
export const UMBRAL = 45;
const MX = "-06:00";

/* ---------- Texto ---------- */

/* Para cruzar títulos: minúsculas, sin acentos, solo letras y números. */
export const normalizar = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", iquest: "¿", iexcl: "¡" };
export const decodificar = (s) =>
  String(s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ENTIDADES[e.toLowerCase()] ?? m;
  });

/* HTML de WordPress -> texto: un párrafo por línea, sin etiquetas ni comentarios de bloques. */
export const htmlATexto = (html) =>
  decodificar(
    String(html ?? "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|li)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

/* Errores conocidos de los títulos de WordPress (análisis del 09/12/2026). */
const CORRECCIONES = [
  [/\bESUEMA\b/g, "ESQUEMA"],
  [/\besuema\b/g, "esquema"],
  [/\bperiontal\b/gi, (m) => (m === m.toUpperCase() ? "PERIODONTAL" : "periodontal")],
  [/DESCOMPRESIÓNCERVICAL/g, "DESCOMPRESIÓN CERVICAL"],
  [/\bembace\b/g, "envase"],
  [/\bVETERIARIA\b/g, "VETERINARIA"],
];
export const corregirTitulo = (t) => CORRECCIONES.reduce((s, [re, por]) => s.replace(re, por), decodificar(t).replace(/\s+/g, " ").trim());

/* La descripción de la plataforma no repite lo que ya sale de los campos (tema, ponente, fecha) ni promete constancias
   con fechas escritas a mano. */
const FUERA = [/^tema\s*:/i, /^(ponentes?|presentador(es)?)\s*:/i, /^:/, /^fecha\s*:/i, /constancia/i, /da like y s[ií]guenos/i];
export function limpiarDescripcion(lineas) {
  const out = [];
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    /* "Ponente:" solo, con el nombre en la línea siguiente: se quitan las dos. */
    if (/^ponentes?\s*:\s*$/i.test(l)) {
      i++;
      continue;
    }
    if (FUERA.some((re) => re.test(l))) continue;
    out.push(l);
  }
  const texto = out.join("\n\n").trim();
  return texto ? texto.slice(0, 4000) : "";
}

/* El ponente viene escrito de varias formas: "Ponente: MVZ. Ana Pérez.", "Ponente:" con el nombre en la línea siguiente,
   "Ponente" y ": MVZ…" en líneas separadas, "Presentador: …" o dentro del párrafo de la invitación. Se corta donde empieza
   el aviso de la constancia ("Al término…", "Al día siguiente…", "A partir…"). */
const ETIQUETA_PONENTE = /(?:^|\s|”|")(?:ponentes?|presentador(?:es)?|imparte)\s*:\s*(.*)$/i;
const CORTE_PONENTE = /\s+(?:al t[ée]rmino|al d[ií]a siguiente|a partir)\b.*$/i;
const limpiarNombre = (v) => v.replace(CORTE_PONENTE, "").replace(/^[\s"“:]+|["”.\s]+$/g, "").trim();
export function ponenteDe(lineas) {
  for (let i = 0; i < lineas.length; i++) {
    let l = lineas[i];
    /* "Ponente" solo y ": MVZ…" en la línea siguiente. */
    if (/^(ponentes?|presentador(es)?)$/i.test(l) && /^:/.test(lineas[i + 1] ?? "")) l = `${l}${lineas[i + 1]}`;
    const m = ETIQUETA_PONENTE.exec(l);
    if (!m) continue;
    const v = limpiarNombre(m[1] || lineas[i + 1] || "");
    if (v) return v;
  }
  return "";
}

/* Grados que aparecen al inicio del nombre del ponente. "M. en C." se reconoce como una sola pieza. */
const GRADO_PIEZA = /^(m\.?\s*en\s*c\.?|mvz|mv|dr|dra|mc|msc|m\.?sc|dipl|cert|esp|phd|mtro|mtra|mst|cd|lic|qfb|mspa|mca|mpa)\.?(?=\s|,|$)/i;
/* Siglas con punto entre letras: "M.V.Z." se toma como "MVZ.". */
const SIGLA_PUNTEADA = /^((?:[a-z]\.){2,})(?=\s|,|$)/i;
/* Separa grado y nombre: "MVZ. Msc. Dipl Luis de León" -> { grado: "MVZ. MSC. DIPL.", nombre: "Luis de León" }. */
export function separarPonente(texto) {
  let resto = String(texto ?? "").replace(/\s+/g, " ").trim();
  const piezas = [];
  for (;;) {
    const sigla = SIGLA_PUNTEADA.exec(resto);
    const m = sigla && !/^m\.\s*en/i.test(resto) ? sigla : GRADO_PIEZA.exec(resto);
    if (!m) break;
    const p = (m === sigla ? m[0].replace(/\./g, "") : m[0]).toUpperCase().replace(/\s+/g, " ").replace(/\.?$/, ".");
    piezas.push(p.replace(/^M\.? ?EN ?C\.$/, "M. EN C."));
    resto = resto.slice(m[0].length).replace(/^[\s,]+/, "");
  }
  return { grado: limpiarGrado(piezas.join(" ")).trim(), nombre: resto.replace(/[.,]+$/, "").trim() };
}

/* Slug de WordPress para la plataforma: mismas letras (sirve para las redirecciones), máximo 60, sin guion al final. */
export const slugDe = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

export const youtubeIdDe = (url) => {
  const m = /(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/.exec(String(url ?? ""));
  return m ? m[1] : "";
};

/* "15/12/2026 20:00" (hora del centro de México) -> ISO en UTC. */
export const inicioDeFechaMx = (s) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/.exec(String(s ?? "").trim());
  return m ? new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00${MX}`).toISOString() : "";
};

/* ISO UTC -> "DD/MM/AAAA HH:MM" en el centro de México, para que quien revise lea la hora local. */
export const fechaMx = (iso) => {
  if (!iso) return "";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
};

/* ---------- CSV ---------- */

const leerCsv = (archivo) => parse(readFileSync(archivo), { columns: true, bom: true, relax_quotes: true, skip_empty_lines: true });
const csvDeCarpeta = (carpeta) => {
  const csv = readdirSync(carpeta).filter((f) => f.toLowerCase().endsWith(".csv"));
  if (csv.length !== 1) throw new GuardaError(`En ${basename(carpeta)} debe haber un solo CSV (hay ${csv.length}).`);
  return join(carpeta, csv[0]);
};
/* La columna del banner cambia de nombre entre entregas ("archivo en el ZIP" / "archivo en la carpeta banners"). */
const col = (fila, ...prefijos) => {
  const k = Object.keys(fila).find((c) => prefijos.some((p) => c.toLowerCase().startsWith(p)));
  return k ? String(fila[k] ?? "").trim() : "";
};
const celda = (v) => {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const COLUMNAS = ["accion", "origen", "wp_id", "cruce", "slug", "titulo", "inicio_utc", "fecha_mx", "grado", "ponente", "youtube_id", "banner", "descripcion", "notas"];
export const aCsv = (filas) => "﻿" + [COLUMNAS.join(","), ...filas.map((f) => COLUMNAS.map((c) => celda(f[c])).join(","))].join("\r\n") + "\r\n";

/* ---------- Paso 1: preparar ---------- */

/* Webinars de 2020 que en WordPress quedaron con fecha del 27/02/2024 al duplicarlos (análisis del 09/12/2026). */
export const FECHA_DUDOSA = new Set(["24418"]);
/* Fechas corregidas con lo que dice la propia descripción: "Paciente ciego" es del ciclo 2020 y su constancia salía "a
   partir del 19 de diciembre", así que fue el 18/12/2020 a las 20:00 (UTC-6). */
export const FECHA_CORREGIDA = { "24396": "2020-12-19T02:00:00.000Z" };

/* Títulos de la carpeta de anteriores que no son iguales en el export (revisados a mano el 09/12/2026). */
export const CRUCES_MANUALES = {
  [normalizar("Enfrentando la enfermedad periontal")]: "31705",
  [normalizar("Descubre cómo el Lean Manufacturing puede revolucionar tu clínica veterinaria. Introducción práctica para veterinarios.")]: "31088",
  [normalizar("Ojo Seco. Dr mi perro esta igual, no mejora.")]: "17288",
};

/* Del export, el webinar que corresponde a un título: primero el cruce manual, luego el título exacto; si hay varios,
   el publicado. */
export function buscarEnExport(titulo, exportFilas) {
  const k = normalizar(titulo);
  const manual = CRUCES_MANUALES[k];
  if (manual) {
    const f = exportFilas.find((x) => x.wp_id === manual);
    return f ? { fila: f, cruce: "manual" } : { fila: null, cruce: "sin cruce" };
  }
  const todos = exportFilas.filter((x) => normalizar(decodificar(x.titulo)) === k);
  const fila = todos.find((x) => x.estado === "publish" && x.inicio_utc) ?? todos.find((x) => x.inicio_utc) ?? null;
  return { fila, cruce: fila ? (todos.length > 1 ? "exacto (varios: se toma el publicado)" : "exacto") : "sin cruce" };
}

function bannerDe(carpeta, archivo, convertidos, notas) {
  if (!archivo) {
    notas.push("sin banner");
    return "";
  }
  /* Si ya se convirtió a WebP (misma proporción, máximo 1920 px de ancho), se usa esa versión. */
  const webp = join(convertidos, basename(archivo, extname(archivo)) + ".webp");
  if (existsSync(webp)) return webp;
  const original = resolve(carpeta, "banners", archivo);
  if (!existsSync(original)) {
    notas.push("el banner no está en la carpeta");
    return "";
  }
  if (statSync(original).size > FLYER_MAX) notas.push(`el banner pasa de 2 MB: conviértelo a banners-webp/${basename(webp)}`);
  return original;
}

function datosDelExport(fila, notas) {
  const lineas = htmlATexto(fila?.descripcion_html);
  const { grado, nombre } = separarPonente(ponenteDe(lineas));
  if (!nombre) notas.push("falta el ponente");
  if (!grado) notas.push("falta el grado");
  if (/ y |,| e /i.test(nombre)) notas.push("varios ponentes: revisar");
  return { grado, ponente: nombre, descripcion: limpiarDescripcion(lineas) };
}

/* Grado con el que aparece un nombre en el texto de ponentes de otros webinars. */
export function gradoEnOtroWebinar(nombre, filas) {
  const n = normalizar(nombre);
  for (const otra of filas) {
    const texto = otra.ponente ?? "";
    for (const parte of texto.split(/\s+y\s+|,\s*/)) {
      const { grado, nombre: resto } = separarPonente(parte);
      if (grado && normalizar(resto) === n) return grado;
    }
    if (otra.grado && normalizar(texto) === n) return otra.grado;
  }
  return "";
}

export function preparar({ anteriores, proximos, exportDir, salida }) {
  const exportCsv = join(exportDir, "webinars.csv");
  if (!existsSync(exportCsv)) throw new GuardaError("La carpeta del export no tiene webinars.csv.");
  const exp = leerCsv(exportCsv);
  const convertidos = join(salida, "banners-webp");
  const filas = [];
  const omitidas = [];

  if (anteriores) {
    for (const e of leerCsv(csvDeCarpeta(anteriores))) {
      const titulo = col(e, "título", "titulo");
      const video = youtubeIdDe(col(e, "video"));
      if (!video) {
        omitidas.push(titulo);
        continue;
      }
      const notas = [];
      const { fila, cruce } = buscarEnExport(titulo, exp);
      if (!fila) notas.push("no se encontró en el export: falta fecha, slug y ponente");
      if (fila && FECHA_DUDOSA.has(fila.wp_id)) notas.push("fecha dudosa: en WordPress quedó el 27/02/2024; confirmar con Kirón");
      const inicioExport = fila ? (FECHA_CORREGIDA[fila.wp_id] ?? fila.inicio_utc) : "";
      if (fila && FECHA_CORREGIDA[fila.wp_id]) notas.push("fecha corregida con la descripción (en WordPress decía 27/02/2024)");
      const tituloFinal = corregirTitulo(cruce === "manual" && fila ? decodificar(fila.titulo) : titulo);
      if (tituloFinal.length > 120) notas.push("título de más de 120 caracteres");
      const d = fila ? datosDelExport(fila, notas) : { grado: "", ponente: "", descripcion: "" };
      filas.push({
        accion: "importar",
        origen: "anterior",
        wp_id: fila?.wp_id ?? "",
        cruce,
        slug: slugDe(fila?.slug || tituloFinal),
        titulo: tituloFinal,
        inicio_utc: inicioExport ? new Date(inicioExport).toISOString() : "",
        fecha_mx: inicioExport ? fechaMx(inicioExport) : "",
        ...d,
        youtube_id: video,
        banner: bannerDe(anteriores, col(e, "banner"), convertidos, notas),
        notas: notas.join("; "),
      });
    }
  }

  if (proximos) {
    for (const p of leerCsv(csvDeCarpeta(proximos))) {
      const notas = [];
      const titulo = col(p, "título", "titulo");
      const { fila, cruce } = buscarEnExport(titulo, exp);
      const lineas = col(p, "descripción", "descripcion").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const { grado, nombre } = separarPonente(ponenteDe(lineas));
      if (!nombre) notas.push("falta el ponente");
      if (!grado) notas.push("falta el grado");
      const inicio = inicioDeFechaMx(col(p, "fecha inicio"));
      if (!inicio) notas.push("fecha de inicio ilegible");
      filas.push({
        accion: "importar",
        origen: "proximo",
        wp_id: fila?.wp_id ?? "",
        cruce,
        slug: slugDe(fila?.slug || titulo),
        titulo: corregirTitulo(titulo),
        inicio_utc: inicio,
        fecha_mx: inicio ? fechaMx(inicio) : "",
        grado,
        ponente: nombre,
        youtube_id: "",
        banner: bannerDe(proximos, col(p, "banner"), convertidos, notas),
        descripcion: limpiarDescripcion(lineas),
        notas: notas.join("; "),
      });
    }
  }

  /* Sin grado: si el mismo ponente aparece con grado en otro webinar ("… y M. en C. Juan Pablo Martínez"), se toma ese. */
  for (const f of filas) {
    if (f.grado || !f.ponente) continue;
    const grado = gradoEnOtroWebinar(f.ponente, filas);
    if (grado) {
      f.grado = grado;
      f.notas = f.notas.replace(/(^|; )falta el grado/, "$1grado tomado de otro webinar del mismo ponente");
    }
  }

  /* Slugs repetidos: el segundo lleva el año. */
  const vistos = new Set();
  for (const f of filas) {
    if (vistos.has(f.slug)) {
      f.slug = slugDe(`${f.slug.slice(0, 54)}-${f.inicio_utc.slice(0, 4)}`);
      f.notas = [f.notas, "slug repetido: se le agregó el año"].filter(Boolean).join("; ");
    }
    vistos.add(f.slug);
  }
  mkdirSync(salida, { recursive: true });
  const archivo = join(salida, "webinars-revision.csv");
  writeFileSync(archivo, aCsv(filas));
  return { archivo, filas, omitidas };
}

/* ---------- Paso 2: cargar ---------- */

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TIPOS = { ".jpg": "jpg", ".jpeg": "jpg", ".png": "png", ".webp": "webp" };
const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/* Errores de una fila de la hoja revisada. Lista vacía = se puede cargar. */
export function validarFila(f) {
  const e = [];
  if (!["anterior", "proximo"].includes(f.origen)) e.push("origen debe ser anterior o proximo");
  if (!SLUG_RE.test(f.slug ?? "") || f.slug.length > 60 || f.slug === "proximo") e.push("slug inválido");
  const t = (f.titulo ?? "").trim();
  if (!t || t.length > 120) e.push("título vacío o de más de 120 caracteres");
  if (!esGradoPonente((f.grado ?? "").trim())) e.push("grado inválido (mayúsculas y puntos, por ejemplo MVZ o DRA.)");
  const p = (f.ponente ?? "").trim();
  if (!p || p.length > 120) e.push("ponente vacío o de más de 120 caracteres");
  if (!f.inicio_utc || Number.isNaN(Date.parse(f.inicio_utc))) e.push("inicio_utc inválido");
  if (f.origen === "anterior" && !/^[A-Za-z0-9_-]{11}$/.test(f.youtube_id ?? "")) e.push("falta el video de YouTube");
  if ((f.descripcion ?? "").length > 4000) e.push("descripción de más de 4000 caracteres");
  if (f.banner) {
    if (!TIPOS[extname(f.banner).toLowerCase()]) e.push("el banner debe ser JPG, PNG o WebP");
    else if (!existsSync(f.banner)) e.push("no se encuentra el banner");
    else if (statSync(f.banner).size > FLYER_MAX) e.push("el banner pasa de 2 MB");
  }
  return e;
}

/* consulta(texto, parámetros) -> filas (postgres.js o PGlite). subir(ruta, bytes, mime) sube al bucket "webinars".
   Devuelve { nuevos, actualizados, existentes }. Si alguna fila no es válida, no escribe nada. */
export async function cargar({ filas, consulta, subir, marca = "kiron", actualizar = false, log = console.log }) {
  const aCargar = filas.filter((f) => (f.accion ?? "importar").trim().toLowerCase() === "importar");
  const errores = aCargar.flatMap((f) => validarFila(f).map((m) => `fila ${filas.indexOf(f) + 2} (${f.slug || f.titulo}): ${m}`));
  if (errores.length) throw new GuardaError(`La hoja tiene ${errores.length} error(es); no se cargó nada.\n- ${errores.join("\n- ")}`);
  const r = { nuevos: 0, actualizados: 0, existentes: 0 };
  for (const f of aCargar) {
    const [ya] = await consulta("select id from public.webinars where marca = $1 and slug = $2", [marca, f.slug]);
    if (ya && !actualizar) {
      r.existentes++;
      continue;
    }
    let flyer = null;
    if (f.banner) {
      const tipo = TIPOS[extname(f.banner).toLowerCase()];
      flyer = `${marca}/${f.slug}-${randomBytes(4).toString("hex")}.${tipo}`;
      await subir(flyer, readFileSync(f.banner), MIME[tipo]);
    }
    const anterior = f.origen === "anterior";
    const v = [
      marca, f.slug, f.titulo.trim(), f.titulo.trim(), f.descripcion?.trim() || null, f.grado.trim(), f.ponente.trim(), new Date(f.inicio_utc).toISOString(),
      DURACION, UMBRAL, anterior ? "youtube" : "facebook", anterior ? f.youtube_id : null, anterior ? null : FACEBOOK_KIRON, anterior ? f.youtube_id : null, flyer,
    ];
    if (ya) {
      await consulta(
        `update public.webinars set titulo = $3, titulo_en = $4, descripcion = $5, grado = $6, ponente = $7, inicio = $8, duracion = $9, umbral = $10,
           modo = $11, youtube_id = $12, facebook_url = $13, grabacion_id = $14, flyer_ruta = coalesce($15, flyer_ruta)
         where marca = $1 and slug = $2`,
        v,
      );
      r.actualizados++;
    } else {
      await consulta(
        `insert into public.webinars (marca, slug, titulo, titulo_en, descripcion, grado, ponente, inicio, duracion, umbral, modo, youtube_id, facebook_url, grabacion_id, flyer_ruta, publicado)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, true)`,
        v,
      );
      r.nuevos++;
    }
  }
  log(`Webinars: ${r.nuevos} nuevos, ${r.actualizados} actualizados, ${r.existentes} ya existían y no se tocaron.`);
  return r;
}

/* ---------- Línea de comandos ---------- */

async function main(args) {
  const paso = args[0];
  if (paso === "preparar") {
    const salida = opcion(args, "salida");
    if (!salida || !opcion(args, "export") || (!opcion(args, "anteriores") && !opcion(args, "proximos")))
      throw new GuardaError("Uso: preparar --anteriores=<carpeta> --proximos=<carpeta> --export=<carpeta> --salida=<carpeta>");
    const { archivo, filas, omitidas } = preparar({ anteriores: opcion(args, "anteriores"), proximos: opcion(args, "proximos"), exportDir: opcion(args, "export"), salida });
    const conNotas = filas.filter((f) => f.notas).length;
    console.log(`Hoja de revisión: ${archivo}`);
    console.log(`${filas.length} webinars (${filas.filter((f) => f.origen === "anterior").length} anteriores, ${filas.filter((f) => f.origen === "proximo").length} próximos); ${conNotas} con notas para revisar.`);
    if (omitidas.length) console.log(`Omitidas (sin video): ${omitidas.join(", ")}`);
    return 0;
  }
  if (paso === "cargar") {
    const revision = opcion(args, "revision");
    if (!revision) throw new GuardaError("Uso: cargar --revision=<archivo.csv> [--marca=kiron] [--actualizar] [--produccion=<ref>]");
    const filas = leerCsv(revision);
    /* Primero la hoja (sin conexión): si tiene errores no se abre ninguna conexión. */
    const errores = filas.filter((f) => (f.accion ?? "").trim().toLowerCase() === "importar").flatMap(validarFila);
    if (errores.length) await cargar({ filas, consulta: async () => [], subir: async () => {} });
    verificarProyecto({ databaseUrl: process.env.DATABASE_URL, supabaseUrl: process.env.SUPABASE_URL ?? null, produccion: opcion(args, "produccion") });
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new GuardaError("Falta SUPABASE_SERVICE_ROLE_KEY.");
    const { default: postgres } = await import("postgres");
    const { createClient } = await import("@supabase/supabase-js");
    const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
    const storage = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }).storage.from("webinars");
    try {
      await cargar({
        filas,
        marca: opcion(args, "marca") ?? "kiron",
        actualizar: args.includes("--actualizar"),
        consulta: (texto, params) => sql.unsafe(texto, params),
        subir: async (ruta, bytes, mime) => {
          const { error } = await storage.upload(ruta, bytes, { contentType: mime, cacheControl: "31536000", upsert: false });
          if (error) throw new Error(`No se pudo subir ${ruta}: ${error.message}`);
        },
      });
    } finally {
      await sql.end();
    }
    return 0;
  }
  throw new GuardaError("Paso desconocido. Usa preparar o cargar.");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).then(
    (c) => process.exit(c),
    (e) => {
      console.error(e instanceof GuardaError ? e.message : e);
      process.exit(e instanceof GuardaError ? 2 : 1);
    },
  );
}
