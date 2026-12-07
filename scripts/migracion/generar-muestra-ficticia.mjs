#!/usr/bin/env node
/**
 * Genera una exportación con DATOS FICTICIOS y la misma estructura que exportar-kiron.php, para probar
 * importar-legado.mjs, crear-cuentas.mjs y el inicio de sesión con contraseñas de WordPress sin datos personales.
 * Port de Kiron_Migracion_WordPress_v1_24-11-2026 con los casos difíciles del plan (paso 4):
 *   correos con mayúsculas, los cuatro formatos de hash (phpass, $wp$ bcrypt, bcrypt, MD5), contraseña de más de 72 bytes,
 *   contraseña corta, hash corrupto, cuenta sin hash, cuenta sin nombre, rol de WordPress administrator (entra como mvz),
 *   ocupaciones para --clave-ocupacion=ocupacion, una cuenta para anonimizar (H-024), constancias de curso con folio de
 *   Tutor y registros a webinar con y sin constancia (uno sin usuario_wp_id).
 *
 * Contraseñas: se generan al azar en cada corrida (nunca fijas en el código). Los hashes se calculan aquí con los mismos
 * algoritmos que WordPress (verificado contra vectores de WordPress y de phpass en las pruebas).
 * Las contraseñas en claro van SOLO a <carpeta>/privado/contrasenas-de-prueba.csv, y el script se niega a escribir dentro
 * del repositorio: la carpeta destino tiene que estar fuera (p. ej. ../muestra-ficticia-kiron).
 *
 * Uso: npm run migracion:muestra -- <carpeta_fuera_del_repo> [--usuarios=N]   (N >= 12; por defecto 30)
 * Después: npm run migracion:importar -- <carpeta>  y  npm run migracion:cuentas -- --clave-ocupacion=ocupacion
 */
import { Buffer } from "node:buffer";
import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import bcrypt from "bcryptjs";
import { opcion } from "./guarda.mjs";

export const RAIZ_REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const MARCA_MUESTRA = "muestra-ficticia.txt";
export const ARCHIVO_CONTRASENAS = join("privado", "contrasenas-de-prueba.csv");

/* ---------- Hashes con los algoritmos de WordPress ---------- */
const ITOA64 = "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

function encode64(input, count) {
  let output = "";
  let i = 0;
  do {
    let value = input[i++];
    output += ITOA64[value & 0x3f];
    if (i < count) value |= input[i] << 8;
    output += ITOA64[(value >> 6) & 0x3f];
    if (i++ >= count) break;
    if (i < count) value |= input[i] << 16;
    output += ITOA64[(value >> 12) & 0x3f];
    if (i++ >= count) break;
    output += ITOA64[(value >> 18) & 0x3f];
  } while (i < count);
  return output;
}

/* phpass portable ($P$), como wp_hash_password antes de WordPress 6.8. log2 = 13 ("B") es el valor de WordPress. */
export function hashPhpass(password, salt = encode64(randomBytes(6), 6), log2 = 13) {
  const pw = Buffer.from(password, "utf8");
  let count = 1 << log2;
  let digest = createHash("md5").update(Buffer.concat([Buffer.from(salt, "binary"), pw])).digest();
  do digest = createHash("md5").update(Buffer.concat([digest, pw])).digest();
  while (--count);
  return `$P$${ITOA64[log2]}${salt}${encode64(digest, 16)}`;
}
/* bcrypt de PHP ($2y$). costo 10: el mínimo habitual de WordPress, para que la muestra se genere rápido. */
export const hashBcrypt = (password, costo = 10) => bcrypt.hashSync(password, costo).replace(/^\$2[ab]\$/, "$2y$");
/* WordPress 6.8+: "$wp" + bcrypt(base64(HMAC-SHA384(contraseña, "wp-sha384"))). */
export const hashWpBcrypt = (password, costo = 10) => "$wp" + hashBcrypt(createHmac("sha384", "wp-sha384").update(password, "utf8").digest("base64"), costo);
export const hashMd5 = (password) => createHash("md5").update(password, "utf8").digest("hex");

/* ---------- Casos ---------- */
/* resultado = lo que debe responder migrarPasswordLegado con la contraseña correcta. */
export const CASOS = [
  { caso: "phpass", formato: "phpass", resultado: "migrada", ocupacion: "M.V.Z." },
  { caso: "wp_bcrypt", formato: "wp_bcrypt", resultado: "migrada", ocupacion: "Médico Veterinario" },
  { caso: "bcrypt", formato: "bcrypt", resultado: "migrada", ocupacion: "Estudiante" },
  { caso: "md5", formato: "md5", resultado: "migrada", ocupacion: "Zootecnista" },
  { caso: "correo_mayusculas", formato: "phpass", resultado: "migrada", correo: (i) => `Medico${i}.Mayus@Ejemplo.TEST` },
  { caso: "sin_nombre", formato: "phpass", resultado: "migrada", sinNombre: true },
  { caso: "admin_en_wordpress", formato: "phpass", resultado: "migrada", rolesWp: "administrator" },
  { caso: "mas_de_72_bytes", formato: "phpass", resultado: "fuera_de_politica", longitud: 80 },
  /* Depende del mínimo configurado en Supabase ([FALTA DATO]; por defecto 6): con 6 o más, fuera_de_politica. */
  { caso: "contrasena_corta", formato: "phpass", resultado: "fuera_de_politica", longitud: 5 },
  { caso: "hash_corrupto", formato: "phpass", resultado: "no_coincide", corrupto: true },
  { caso: "sin_hash", formato: null, resultado: "sin_legado" },
  /* Se anonimiza después de cargar (anonimizar-caso.sql): su contraseña se borra y ya no entra. */
  { caso: "anonimizar", formato: "phpass", resultado: "sin_legado" },
];
export const MIN_USUARIOS = CASOS.length;

const csv = (filas) =>
  filas
    .map((f) =>
      f
        .map((v) => {
          const s = v === null || v === undefined ? "" : String(v);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\n") + "\n";
const iso = (d) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
const ALFANUM = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export const contrasenaAleatoria = (n = 16) => Array.from({ length: n }, () => ALFANUM[randomInt(ALFANUM.length)]).join("");

/* El destino debe estar fuera del repositorio, y vacío o con una muestra anterior. */
export function validarDestino(destino) {
  if (!destino) throw new Error("Uso: npm run migracion:muestra -- <carpeta_fuera_del_repo> [--usuarios=N]");
  const abs = resolve(destino);
  const rel = relative(RAIZ_REPO, abs);
  if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) {
    throw new Error("La carpeta destino está dentro del repositorio: las contraseñas de prueba nunca se escriben en el repo. Usa una carpeta fuera (p. ej. ../muestra-ficticia-kiron).");
  }
  if (existsSync(abs) && readdirSync(abs).length && !existsSync(join(abs, MARCA_MUESTRA))) {
    throw new Error("La carpeta destino no está vacía y no es una muestra ficticia anterior.");
  }
  return abs;
}

/* Genera la muestra. Devuelve los casos (sin contraseñas) para el resumen. */
export function generarMuestra({ destino, usuarios = 30 }) {
  const dest = validarDestino(destino);
  const N = Math.max(MIN_USUARIOS, Number(usuarios) || 30);
  mkdirSync(join(dest, "privado"), { recursive: true });
  const base = new Date("2023-01-01T12:00:00Z");
  const nombres = ["Ana", "Luis", "María José", "Jorge", "Fernanda", "Ramón", "Sofía", "Iñaki"];
  const apellidos = ["García López", "Hernández", "Pérez Ñúñez", "Martínez", "Olvera Ruiz"];

  const usuariosCsv = [["wp_id", "email", "user_login", "nombre_a_mostrar", "nombre", "apellidos", "telefono", "whatsapp", "ciudad", "estado", "pais", "como_nos_conocio", "roles_wp", "perfil_sugerido", "registrado_en", "foto_url", "instructor_cargo", "instructor_bio", "campos_registro_json"]];
  const pass = [["wp_id", "email", "marca", "formato", "hash"]];
  const claras = [["wp_id", "email", "caso", "resultado_esperado", "contrasena"]];
  const casos = [];

  for (let i = 1; i <= N; i++) {
    const c = CASOS[i - 1] ?? { caso: i % 5 === 0 ? "relleno_wp_bcrypt" : "relleno_phpass", formato: i % 5 === 0 ? "wp_bcrypt" : "phpass", resultado: "migrada" };
    const email = c.correo ? c.correo(i) : `medico${i}@ejemplo.test`;
    const n = nombres[i % nombres.length];
    const a = apellidos[i % apellidos.length];
    const sinNombre = c.sinNombre || (!c.correo && CASOS[i - 1] === undefined && i % 4 === 0);
    const campos = c.ocupacion ? { ocupacion: c.ocupacion } : i % 3 === 0 ? { Especialidad: "Pequeñas especies" } : null;
    usuariosCsv.push([
      i, email, `medico${i}`, sinNombre ? `medico${i}` : `${n} ${a}`, sinNombre ? "" : n, sinNombre ? "" : a,
      "5500000000", "", "Ciudad de México", "", "MX", "Facebook", c.rolesWp ?? "subscriber", c.rolesWp ? "admin" : "medico",
      iso(new Date(base.getTime() + i * 86400000)), "", "", "", campos ? JSON.stringify(campos) : "",
    ]);
    const contrasena = contrasenaAleatoria(c.longitud ?? 16);
    if (c.formato) {
      const hash = c.corrupto
        ? "$P$Bcorrupto"
        : { phpass: hashPhpass, wp_bcrypt: hashWpBcrypt, bcrypt: hashBcrypt, md5: hashMd5 }[c.formato](contrasena);
      pass.push([i, email, "kiron", c.formato, hash]);
    }
    claras.push([i, email, c.caso, c.resultado, contrasena]);
    casos.push({ wp_id: i, email, caso: c.caso, resultado_esperado: c.resultado });
  }
  writeFileSync(join(dest, "usuarios.csv"), csv(usuariosCsv));
  writeFileSync(join(dest, "privado", "password_legado.csv"), csv(pass));
  writeFileSync(join(dest, ARCHIVO_CONTRASENAS), csv(claras));
  writeFileSync(join(dest, "casos.json"), JSON.stringify(casos, null, 2));
  const anonimizar = casos.find((x) => x.caso === "anonimizar");
  writeFileSync(
    join(dest, "anonimizar-caso.sql"),
    `-- Caso H-024 de la muestra ficticia: correr en el SQL Editor del proyecto de PRUEBAS después de importar y antes de
-- crear-cuentas. Marca a wp_id ${anonimizar.wp_id} como anonimizado y vacía sus datos personales en legado.
insert into legado.anonimizaciones (marca, wp_id) values ('kiron', ${anonimizar.wp_id}) on conflict do nothing;
delete from legado.password_legado where marca = 'kiron' and wp_id = ${anonimizar.wp_id};
update legado.usuarios set email = 'anonimizado-kiron-${anonimizar.wp_id}@anonimo.invalid', nombre = null, apellidos = null,
       nombre_a_mostrar = null, telefono = null, whatsapp = null, ciudad = null, campos_registro = null
 where marca = 'kiron' and wp_id = ${anonimizar.wp_id};
`,
  );

  /* Cursos, inscripciones, avance, exámenes y constancias de curso (folio de Tutor: 16 hex en minúsculas). */
  const cursos = [1, 2].map((c) => ({
    wp_id: 1000 + c, slug: `curso-ficticio-${c}`, titulo: `Curso ficticio ${c}`, estado: c === 2 ? "trash" : "publish",
    creado_en: iso(base), modificado_en: iso(base), instructor_wp_id: 1, resumen_html: "", descripcion_html: "<p>Ejemplo</p>", imagen_url: "",
    url_actual: c === 2 ? "" : `https://kironmexico.com/courses/curso-ficticio-${c}/`,
    meta: { _tutor_course_price_type: "free", tutor_course_certificate_template: "tutor_cb_900" },
    modulos: [{ wp_id: 2000 + c, titulo: "Módulo 1", descripcion_html: "", orden: 1, elementos: [
      { wp_id: 3000 + c, tipo: "lesson", slug: "leccion-1", titulo: "Lección 1", estado: "publish", orden: 1, contenido_html: "<p>Video</p>", miniatura_url: "", meta: {} },
      { wp_id: 4000 + c, tipo: "tutor_quiz", slug: "examen-1", titulo: "Examen 1", estado: "publish", orden: 2, contenido_html: "", miniatura_url: "", meta: {}, preguntas: [
        { question_id: 5000 + c, quiz_id: 4000 + c, question_title: "¿Pregunta ficticia?", question_type: "single_choice", question_mark: "1", respuestas: [
          { answer_id: 6000 + c, belongs_question_id: 5000 + c, answer_title: "Sí", is_correct: "1" }, { answer_id: 6100 + c, belongs_question_id: 5000 + c, answer_title: "No", is_correct: "0" } ] } ] } ] }],
  }));
  writeFileSync(join(dest, "cursos.json"), JSON.stringify(cursos));
  writeFileSync(join(dest, "cursos.csv"), csv([["wp_id", "slug", "titulo", "estado", "creado_en", "tipo_precio", "plantilla_certificado", "instructor_wp_id", "url_actual", "modulos", "lecciones", "examenes"],
    ...cursos.map((c) => [c.wp_id, c.slug, c.titulo, c.estado, c.creado_en, "free", "tutor_cb_900", 1, c.url_actual, 1, 1, 1])]));

  const insc = [["wp_id", "usuario_wp_id", "curso_wp_id", "estado", "inscrito_en"]];
  const avance = [["usuario_wp_id", "leccion_wp_id", "curso_wp_id", "completada_en"]];
  const intentos = [["attempt_id", "course_id", "quiz_id", "user_id", "total_questions", "total_answered_questions", "total_marks", "earned_marks", "attempt_info", "attempt_status", "attempt_started_at", "attempt_ended_at", "is_manually_reviewed", "manually_reviewed_at", "result"]];
  const resp = [["attempt_answer_id", "user_id", "quiz_id", "question_id", "quiz_attempt_id", "given_answer", "question_mark", "achieved_mark", "minus_mark", "is_correct"]];
  const constancias = [["folio", "usuario_wp_id", "curso_wp_id", "emitida_en", "nombre_titular", "plantilla_wp", "url_verificacion_actual"]];
  for (let i = 1; i <= N; i++) {
    insc.push([7000 + i, i, 1001, i % 2 ? "completed" : "cancel", iso(base)]);
    avance.push([i, 3001, 1001, iso(base)]);
    if (i % 2) {
      intentos.push([8000 + i, 1001, 4001, i, 1, 1, 1, 1, "{}", "attempt_ended", iso(base), iso(base), 0, "", "pass"]);
      resp.push([9000 + i, i, 4001, 5001, 8000 + i, "6001", 1, 1, 0, 1]);
      const folio = (0x1a2b3c4d5e6f0000n + BigInt(i)).toString(16).padStart(16, "0");
      constancias.push([folio, i, 1001, iso(base), `Titular Ficticio ${i}`, "tutor_cb_900", `https://kironmexico.com/certificado-de-tutor/?cert_hash=${folio}`]);
    }
  }
  writeFileSync(join(dest, "inscripciones.csv"), csv(insc));
  writeFileSync(join(dest, "avance_lecciones.csv"), csv(avance));
  writeFileSync(join(dest, "intentos_examen.csv"), csv(intentos));
  writeFileSync(join(dest, "respuestas_examen.csv"), csv(resp));
  writeFileSync(join(dest, "constancias_cursos.csv"), csv(constancias));
  writeFileSync(join(dest, "plantillas_certificado.json"), JSON.stringify([{ clave: "tutor_cb_900", wp_id: 900, titulo: "Plantilla ficticia", estado: "publish", orientacion: "portrait", diseno: { data: {} }, imagenes: [] }]));

  /* Webinar con registros: con constancia, sin constancia y uno sin usuario_wp_id (solo correo). */
  const webinars = [["wp_id", "slug", "titulo", "estado", "inicio_utc", "fin_utc", "zona_horaria", "url_actual", "imagen_url", "plantilla_constancia", "registros", "descripcion_html"],
    [500, "webinar-ficticio", "Webinar ficticio, con coma", "publish", iso(base), iso(base), "America/Mexico_City", "https://kironmexico.com/evento/webinar-ficticio/", "", "500.png", N + 1, "<p>Descripción ficticia</p>"]];
  writeFileSync(join(dest, "webinars.csv"), csv(webinars));
  const regs = [["wp_id", "webinar_wp_id", "usuario_wp_id", "usuario_por", "email", "nombre", "apellidos", "telefono", "estado", "registrado_en", "campos_extra_json", "tiene_constancia_hoy"]];
  for (const u of casos) regs.push([600 + u.wp_id, 500, u.wp_id, "correo", u.email.toLowerCase(), "Nombre", "Apellido", "", "y", iso(base), "", u.wp_id % 3 ? "si" : "no"]);
  regs.push([600 + N + 1, 500, "", "", "sin.cuenta@ejemplo.test", "Persona", "Sin Cuenta", "", "y", iso(base), "", "si"]);
  writeFileSync(join(dest, "registros_webinar.csv"), csv(regs));
  writeFileSync(join(dest, "calificaciones_curso.csv"), csv([["wp_id", "usuario_wp_id", "curso_wp_id", "estrellas", "comentario", "creada_en"], [1, 3, 1001, 5, "Muy bueno", iso(base)]]));
  writeFileSync(join(dest, "redirecciones.csv"), csv([["ruta_actual", "tipo", "wp_id", "slug", "destino_sugerido", "nota"],
    ["/producto/producto-ficticio/", "product", 10, "producto-ficticio", "/es/producto/producto-ficticio", ""],
    ["/certificado-de-tutor/?cert_hash={folio}", "certificado", "", "", "/es/verificar/{folio}", "Regla con parámetro"]]));

  const n = (f) => f.length - 1;
  writeFileSync(join(dest, "conteos.csv"), csv([["entidad", "total_en_wordpress", "filas_exportadas"],
    ["usuarios", N, N], ["passwords", N, n(pass)], ["cursos", 2, 2], ["inscripciones", n(insc), n(insc)], ["avance_lecciones", n(avance), n(avance)], ["intentos_examen", n(intentos), n(intentos)],
    ["respuestas_examen", n(resp), n(resp)], ["constancias_cursos", n(constancias), n(constancias)], ["plantillas_certificado", 1, 1], ["webinars", 1, 1],
    ["registros_webinar", n(regs), n(regs)], ["calificaciones_curso", 1, 1], ["redirecciones", "", 2]]));
  writeFileSync(join(dest, MARCA_MUESTRA), "Muestra con datos ficticios (.test). privado/contrasenas-de-prueba.csv tiene contraseñas en claro: no lo copies al repositorio.\n");
  return { destino: dest, usuarios: N, casos, passwords: n(pass) };
}

/* ---------- Línea de comandos ---------- */
function main() {
  const args = process.argv.slice(2);
  const destino = args.find((a) => !a.startsWith("--"));
  try {
    const r = generarMuestra({ destino, usuarios: opcion(args, "usuarios") ?? 30 });
    console.log(`Muestra ficticia: ${r.usuarios} usuarios (${r.passwords} con hash), ${CASOS.length} casos especiales.`);
    console.log("Contraseñas de prueba en privado/contrasenas-de-prueba.csv de la carpeta destino (fuera del repositorio).");
  } catch (e) {
    console.error(e instanceof Error ? e.message : "No se pudo generar la muestra.");
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
