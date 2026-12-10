#!/usr/bin/env node
/**
 * Carga una exportación de WordPress (carpeta generada por exportar-kiron.php) al esquema "legado" de Supabase.
 * Port de Kiron_Migracion_WordPress_v1_24-11-2026 sin cambios en la carga (plan de migración, sección 2), más:
 *   - Guarda (guarda.mjs, decisión del 07/12/2026): solo el proyecto de pruebas, salvo --produccion=<ref>.
 *   - En pruebas, antes de escribir nada revisa que TODOS los correos de usuarios.csv, privado/password_legado.csv y
 *     registros_webinar.csv terminen en .test: la exportación real nunca entra al proyecto de pruebas.
 *   - Se puede importar como módulo (pruebas): importarLegado({ sql, carpeta, marca, log }).
 *
 * Uso (desde la raíz; conexión DIRECTA 5432 con el usuario postgres, no el pooler):
 *   DATABASE_URL=... npm run migracion:importar -- <carpeta_exportacion> [marca] [--produccion=<ref>]
 *
 * - marca: kiron (predeterminada), petspharma o vetspharma.
 * - Es repetible: vuelve a cargar todo lo de esa marca. Conserva cuenta_id y migrado_en ya asignados.
 * - Termina con código 1 si algún total no cuadra con conteos.csv; 2 si la guarda o la configuración lo impiden.
 * - No imprime datos personales: solo conteos.
 */
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "csv-parse";
import { GuardaError, opcion, verificarCorreos, verificarProyecto } from "./guarda.mjs";

const LOTE = 1000;
export const MARCAS = ["kiron", "petspharma", "vetspharma"];

const texto = (v) => (v === undefined || v === null || v === "" ? null : String(v));
const entero = (v) => (v === undefined || v === null || v === "" ? null : Number.parseInt(v, 10));
const numero = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
const fecha = (v) => (v ? v : null);
const json = (v) => {
  if (!v) return null;
  try { return JSON.parse(v); } catch { return { valor: v }; }
};

async function* leerCsv(carpeta, archivo) {
  const ruta = join(carpeta, archivo);
  if (!existsSync(ruta) || readFileSync(ruta, "utf8").trim() === "") return;
  const parser = createReadStream(ruta).pipe(parse({ columns: true, bom: true, relax_quotes: true }));
  for await (const fila of parser) yield fila;
}

/* Archivos de la exportación que traen correos. */
export const ARCHIVOS_CON_CORREO = ["usuarios.csv", join("privado", "password_legado.csv"), "registros_webinar.csv"];

/* Revisión previa (solo lectura de los CSV): en pruebas, todos los correos deben ser .test. Lanza GuardaError. */
export async function revisarExportacion(carpeta, modo) {
  if (!carpeta || !existsSync(join(carpeta, "conteos.csv"))) throw new GuardaError("La carpeta no es una exportación (falta conteos.csv).");
  for (const archivo of ARCHIVOS_CON_CORREO) {
    const correos = [];
    for await (const f of leerCsv(carpeta, archivo)) correos.push(f.email);
    verificarCorreos(correos, modo, archivo);
  }
}

/* Carga completa. sql = cliente de postgres.js. Devuelve el número de entidades que no cuadran. */
/* Una fila por llave, la última que aparece (en un mismo insert ... on conflict Postgres no acepta la llave dos veces). */
export const sinRepetidas = (filas, llaves) => [...new Map(filas.map((f) => [llaves.map((k) => f[k]).join("|"), f])).values()];

export async function importarLegado({ sql, carpeta, marca = "kiron", log = console.log }) {
  if (!MARCAS.includes(marca)) throw new GuardaError(`Marca desconocida: ${marca}.`);
  const filasCsv = (archivo) => leerCsv(carpeta, archivo);

  /* Filas con la misma llave dentro de la exportación (p. ej. /mi-cuenta/ en redirecciones.csv, como página y como ruta de
     cuenta): en las tablas con upsert queda la última y se cuentan aparte para la conciliación. */
  const repetidas = {};
  async function cargarCsv({ archivo, tabla, mapear, columnas, conflicto, actualizar, entidad }) {
    let lote = [];
    let total = 0;
    const vistas = new Set();
    const llaves = conflicto ? conflicto.split(",").map((c) => c.trim()) : [];
    const insertar = async (todas) => {
      /* Dentro de un mismo insert Postgres no acepta dos filas con la misma llave de conflicto: gana la última. */
      const filas = conflicto ? sinRepetidas(todas, llaves) : todas;
      if (!filas.length) return;
      if (conflicto) {
        const set = actualizar.map((c) => (c.includes("=") ? c : `${c} = excluded.${c}`)).join(", ");
        await sql`insert into ${sql(tabla)} ${sql(filas, columnas)}
                  on conflict (${sql.unsafe(conflicto)}) do update set ${sql.unsafe(set)}`;
      } else {
        await sql`insert into ${sql(tabla)} ${sql(filas, columnas)}`;
      }
    };
    for await (const fila of filasCsv(archivo)) {
      const f = { marca, ...mapear(fila) };
      if (conflicto) {
        const k = llaves.map((c) => f[c]).join("|");
        if (vistas.has(k)) repetidas[entidad] = (repetidas[entidad] ?? 0) + 1;
        vistas.add(k);
      }
      lote.push(f);
      if (lote.length >= LOTE) { await insertar(lote); total += lote.length; lote = []; }
    }
    await insertar(lote);
    total += lote.length;
    return total;
  }

  const conteos = {};
  for await (const f of filasCsv("conteos.csv")) {
    conteos[f.entidad] = { wp: entero(f.total_en_wordpress), exp: entero(f.filas_exportadas) };
  }

  const cargados = {};
  const t0 = Date.now();

  // 1. Usuarios y contraseñas (upsert: conserva cuenta_id y migrado_en).
  const colsUsuario = ["marca", "wp_id", "email", "user_login", "nombre_a_mostrar", "nombre", "apellidos", "telefono", "whatsapp", "ciudad", "estado", "pais",
    "como_nos_conocio", "roles_wp", "perfil_sugerido", "registrado_en", "foto_url", "instructor_cargo", "instructor_bio", "campos_registro"];
  cargados.usuarios = await cargarCsv({
    archivo: "usuarios.csv",
    tabla: "legado.usuarios",
    entidad: "usuarios",
    columnas: colsUsuario,
    conflicto: "marca, wp_id",
    actualizar: colsUsuario.filter((c) => !["marca", "wp_id"].includes(c)).concat(["importado_en = now()"]),
    mapear: (f) => ({
      wp_id: entero(f.wp_id), email: f.email.trim().toLowerCase(), user_login: texto(f.user_login), nombre_a_mostrar: texto(f.nombre_a_mostrar),
      nombre: texto(f.nombre), apellidos: texto(f.apellidos), telefono: texto(f.telefono), whatsapp: texto(f.whatsapp), ciudad: texto(f.ciudad),
      estado: texto(f.estado), pais: texto(f.pais), como_nos_conocio: texto(f.como_nos_conocio), roles_wp: texto(f.roles_wp),
      perfil_sugerido: texto(f.perfil_sugerido) ?? "medico", registrado_en: fecha(f.registrado_en), foto_url: texto(f.foto_url),
      instructor_cargo: texto(f.instructor_cargo), instructor_bio: texto(f.instructor_bio), campos_registro: json(f.campos_registro_json),
    }),
  });

  const passwords = join(carpeta, "privado", "password_legado.csv");
  if (existsSync(passwords)) {
    cargados.passwords = await cargarCsv({
      archivo: join("privado", "password_legado.csv"),
      tabla: "legado.password_legado",
      entidad: "passwords",
      columnas: ["marca", "wp_id", "email", "formato", "hash"],
      conflicto: "marca, wp_id",
      actualizar: ["email", "formato", "hash"],
      mapear: (f) => ({ wp_id: entero(f.wp_id), email: f.email.trim().toLowerCase(), formato: f.formato, hash: f.hash }),
    });
  }

  // 2. El resto se reemplaza completo para la marca.
  const reemplazables = ["calificaciones_curso", "registros_webinar", "webinars", "plantillas_certificado", "constancias_cursos",
    "respuestas_examen", "intentos_examen", "avance_lecciones", "inscripciones", "cursos", "redirecciones"];
  for (const t of reemplazables) await sql`delete from ${sql("legado." + t)} where marca = ${marca}`;

  // Cursos (JSON completo por curso).
  const cursos = JSON.parse(readFileSync(join(carpeta, "cursos.json"), "utf8"));
  for (let i = 0; i < cursos.length; i += 50) {
    const filas = cursos.slice(i, i + 50).map((c) => ({
      marca, wp_id: c.wp_id, slug: c.slug, titulo: c.titulo, estado: c.estado, creado_en: c.creado_en || null,
      tipo_precio: c.meta?._tutor_course_price_type ?? null, plantilla_certificado: c.meta?.tutor_course_certificate_template ?? null,
      instructor_wp_id: c.instructor_wp_id ?? null, url_actual: c.url_actual || null, contenido: c,
    }));
    await sql`insert into legado.cursos ${sql(filas, ["marca", "wp_id", "slug", "titulo", "estado", "creado_en", "tipo_precio", "plantilla_certificado", "instructor_wp_id", "url_actual", "contenido"])}`;
  }
  cargados.cursos = cursos.length;

  cargados.inscripciones = await cargarCsv({
    archivo: "inscripciones.csv", tabla: "legado.inscripciones",
    columnas: ["marca", "wp_id", "usuario_wp_id", "curso_wp_id", "estado", "inscrito_en"],
    mapear: (f) => ({ wp_id: entero(f.wp_id), usuario_wp_id: entero(f.usuario_wp_id), curso_wp_id: entero(f.curso_wp_id), estado: texto(f.estado), inscrito_en: fecha(f.inscrito_en) }),
  });
  cargados.avance_lecciones = await cargarCsv({
    archivo: "avance_lecciones.csv", tabla: "legado.avance_lecciones", entidad: "avance_lecciones",
    columnas: ["marca", "usuario_wp_id", "leccion_wp_id", "curso_wp_id", "completada_en"],
    conflicto: "marca, usuario_wp_id, leccion_wp_id", actualizar: ["curso_wp_id", "completada_en"],
    mapear: (f) => ({ usuario_wp_id: entero(f.usuario_wp_id), leccion_wp_id: entero(f.leccion_wp_id), curso_wp_id: entero(f.curso_wp_id), completada_en: fecha(f.completada_en) }),
  });
  cargados.intentos_examen = await cargarCsv({
    archivo: "intentos_examen.csv", tabla: "legado.intentos_examen", columnas: ["marca", "attempt_id", "user_id", "datos"],
    mapear: (f) => ({ attempt_id: entero(f.attempt_id), user_id: entero(f.user_id), datos: f }),
  });
  cargados.respuestas_examen = await cargarCsv({
    archivo: "respuestas_examen.csv", tabla: "legado.respuestas_examen", columnas: ["marca", "attempt_answer_id", "user_id", "datos"],
    mapear: (f) => ({ attempt_answer_id: entero(f.attempt_answer_id), user_id: entero(f.user_id), datos: f }),
  });
  cargados.constancias_cursos = await cargarCsv({
    archivo: "constancias_cursos.csv", tabla: "legado.constancias_cursos",
    columnas: ["marca", "folio", "usuario_wp_id", "curso_wp_id", "emitida_en", "nombre_titular", "plantilla_wp", "url_verificacion_actual"],
    mapear: (f) => ({ folio: f.folio, usuario_wp_id: entero(f.usuario_wp_id), curso_wp_id: entero(f.curso_wp_id), emitida_en: fecha(f.emitida_en),
      nombre_titular: texto(f.nombre_titular), plantilla_wp: texto(f.plantilla_wp), url_verificacion_actual: texto(f.url_verificacion_actual) }),
  });

  const plantillas = JSON.parse(readFileSync(join(carpeta, "plantillas_certificado.json"), "utf8"));
  if (plantillas.length) {
    await sql`insert into legado.plantillas_certificado ${sql(plantillas.map((p) => ({ marca, clave: p.clave, wp_id: p.wp_id, titulo: p.titulo, estado: p.estado,
      orientacion: p.orientacion || null, diseno: p.diseno ?? null, imagenes: p.imagenes ?? [] })), ["marca", "clave", "wp_id", "titulo", "estado", "orientacion", "diseno", "imagenes"])}`;
  }
  cargados.plantillas_certificado = plantillas.length;

  cargados.webinars = await cargarCsv({
    archivo: "webinars.csv", tabla: "legado.webinars",
    columnas: ["marca", "wp_id", "slug", "titulo", "estado", "inicio", "fin", "zona_horaria", "url_actual", "imagen_url", "plantilla_constancia", "registros", "descripcion_html"],
    mapear: (f) => ({ wp_id: entero(f.wp_id), slug: texto(f.slug), titulo: texto(f.titulo), estado: texto(f.estado), inicio: fecha(f.inicio_utc), fin: fecha(f.fin_utc),
      zona_horaria: texto(f.zona_horaria), url_actual: texto(f.url_actual), imagen_url: texto(f.imagen_url), plantilla_constancia: texto(f.plantilla_constancia),
      registros: entero(f.registros), descripcion_html: texto(f.descripcion_html) }),
  });
  cargados.registros_webinar = await cargarCsv({
    archivo: "registros_webinar.csv", tabla: "legado.registros_webinar",
    columnas: ["marca", "wp_id", "webinar_wp_id", "usuario_wp_id", "usuario_por", "email", "nombre", "apellidos", "telefono", "estado", "registrado_en", "campos_extra", "tiene_constancia_hoy"],
    mapear: (f) => ({ wp_id: entero(f.wp_id), webinar_wp_id: entero(f.webinar_wp_id), usuario_wp_id: entero(f.usuario_wp_id), usuario_por: texto(f.usuario_por),
      email: texto(f.email?.trim().toLowerCase()), nombre: texto(f.nombre), apellidos: texto(f.apellidos), telefono: texto(f.telefono), estado: texto(f.estado),
      registrado_en: fecha(f.registrado_en), campos_extra: json(f.campos_extra_json), tiene_constancia_hoy: f.tiene_constancia_hoy === "si" }),
  });
  cargados.calificaciones_curso = await cargarCsv({
    archivo: "calificaciones_curso.csv", tabla: "legado.calificaciones_curso",
    columnas: ["marca", "wp_id", "usuario_wp_id", "curso_wp_id", "estrellas", "comentario", "creada_en"],
    mapear: (f) => ({ wp_id: entero(f.wp_id), usuario_wp_id: entero(f.usuario_wp_id), curso_wp_id: entero(f.curso_wp_id), estrellas: numero(f.estrellas),
      comentario: texto(f.comentario), creada_en: fecha(f.creada_en) }),
  });
  cargados.redirecciones = await cargarCsv({
    archivo: "redirecciones.csv", tabla: "legado.redirecciones", entidad: "redirecciones",
    columnas: ["marca", "ruta_actual", "tipo", "wp_id", "slug", "destino_sugerido", "nota"],
    conflicto: "marca, ruta_actual", actualizar: ["tipo", "wp_id", "slug", "destino_sugerido", "nota"],
    mapear: (f) => ({ ruta_actual: f.ruta_actual, tipo: texto(f.tipo), wp_id: entero(f.wp_id), slug: texto(f.slug), destino_sugerido: texto(f.destino_sugerido), nota: texto(f.nota) }),
  });

  // 3. Conciliación contra la base.
  const enBase = {
    usuarios: "usuarios", passwords: "password_legado", cursos: "cursos", inscripciones: "inscripciones", avance_lecciones: "avance_lecciones",
    intentos_examen: "intentos_examen", respuestas_examen: "respuestas_examen", constancias_cursos: "constancias_cursos",
    plantillas_certificado: "plantillas_certificado", webinars: "webinars", registros_webinar: "registros_webinar",
    calificaciones_curso: "calificaciones_curso", redirecciones: "redirecciones",
  };
  const entidadConteo = { passwords: "usuarios" };
  let descuadres = 0;
  log("entidad".padEnd(24), "wordpress".padStart(10), "exportado".padStart(10), "en base".padStart(10));
  for (const [entidad, tabla] of Object.entries(enBase)) {
    const [{ n }] = await sql`select count(*)::int as n from ${sql("legado." + tabla)} where marca = ${marca}`;
    /* Si la exportación declara la entidad (p. ej. la muestra ficticia declara "passwords" porque trae una cuenta sin
       hash) se usa ese conteo; si no, el de la entidad equivalente (exportar-kiron.php: una contraseña por usuario). */
    const ref = conteos[entidad] ?? conteos[entidadConteo[entidad] ?? entidad] ?? {};
    const dup = repetidas[entidad] ?? 0;
    const esperado = (ref.exp ?? cargados[entidad]) - dup;
    const ok = n === esperado;
    if (!ok) descuadres++;
    log(entidad.padEnd(24), String(ref.wp ?? "").padStart(10), String(ref.exp ?? "").padStart(10), String(n).padStart(10), ok ? (dup ? `  (${dup} repetidas en la exportación; queda la última)` : "") : "  <-- NO CUADRA");
    await sql`insert into legado.conciliacion (marca, entidad, total_wordpress, filas_exportadas, filas_cargadas)
              values (${marca}, ${entidad}, ${ref.wp ?? null}, ${ref.exp ?? null}, ${n})
              on conflict (marca, entidad) do update set total_wordpress = excluded.total_wordpress,
                filas_exportadas = excluded.filas_exportadas, filas_cargadas = excluded.filas_cargadas, cargado_en = now()`;
  }
  log(`\nListo en ${((Date.now() - t0) / 1000).toFixed(1)} s. ${descuadres ? descuadres + " entidades no cuadran." : "Todo cuadra."}`);
  return descuadres;
}

/* ---------- Línea de comandos ---------- */
async function main() {
  const args = process.argv.slice(2);
  const [carpeta, marca = "kiron"] = args.filter((a) => !a.startsWith("--"));
  let guarda;
  try {
    if (!carpeta) throw new GuardaError("Uso: npm run migracion:importar -- <carpeta_exportacion> [marca] [--produccion=<ref>]");
    guarda = verificarProyecto({ databaseUrl: process.env.DATABASE_URL, produccion: opcion(args, "produccion") });
    await revisarExportacion(carpeta, guarda.modo);
  } catch (e) {
    console.error(e instanceof GuardaError ? e.message : "No se pudo leer la exportación.");
    process.exit(2);
  }
  console.log(`Importando ${marca} al proyecto ${guarda.ref} (${guarda.modo}).`);
  const { default: postgres } = await import("postgres");
  const sql = postgres(process.env.DATABASE_URL, { max: 4, onnotice: () => {} });
  let codigo;
  try {
    codigo = (await importarLegado({ sql, carpeta, marca })) ? 1 : 0;
  } catch (e) {
    console.error(e instanceof GuardaError ? e.message : "Falló la conexión o una consulta (sin detalles para no exponer datos).");
    codigo = 2;
  } finally {
    await sql.end({ timeout: 5 });
  }
  process.exit(codigo);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
