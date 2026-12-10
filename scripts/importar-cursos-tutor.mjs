/* Genera supabase/cursos-seed.sql a partir de la exportación de Tutor LMS (Kiron_Cursos_TutorLMS_09-12-2026)
   y las URLs subidas a Supabase Storage (storage-urls.json).
   Uso: node scripts/importar-cursos-tutor.mjs */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SRC = "Kiron_Cursos_TutorLMS_09-12-2026";
const tutorCursos = JSON.parse(readFileSync(join(SRC, "cursos.json"), "utf8"));
const tutorExamenes = JSON.parse(readFileSync(join(SRC, "examenes.json"), "utf8"));
const storageUrls = JSON.parse(readFileSync(join(SRC, "storage-urls.json"), "utf8"));
const realCursos = JSON.parse(readFileSync(join("apps", "api", "src", "data", "real", "cursos.json"), "utf8"));

/* Mapa de WP ID -> slug y metadatos visuales del catálogo real para mantener consistencia con rutas existentes. */
const WP_TO_CATALOG = {
  34748: "oftalmologia",
  34778: "dermatoendocrino",
  34745: "diplomado-integral",
  31539: "inmunologia",
  32532: "inmunologia-felino",
  33265: "inmunologia-canino",
  34105: "diplomado-inmunologia",
  29157: "kiroftal-2",
  28183: "odontologia",
  25768: "simposio-para-cardio",
  21432: "cardiologia-basica",
  18554: "parasitologia",
  17991: "oftalmologia-practica",
  16505: "derma-parasitologia",
};

const catalogBySlug = new Map(realCursos.map((c) => [c.slug, c]));
const examByCursoId = new Map(tutorExamenes.map((e) => [e.curso_id, e]));

const q = (v) => (v === undefined || v === null ? "null" : `'${String(v).replace(/'/g, "''")}'`);
const jsonLiteral = (obj) => `${q(JSON.stringify(obj))}::jsonb`;

const mapQuestion = (pq) => {
  const correctas = [];
  const opciones = (pq.respuestas || []).map((r, idx) => {
    if (r.correcta) correctas.push(idx);
    return String(r.respuesta ?? "").trim();
  });
  const isVf = pq.tipo === "true_false";
  const multi = !isVf && (pq.ajustes?.has_multiple_correct_answer === "1" || correctas.length > 1);
  return {
    tipo: isVf ? "vf" : multi ? "rm" : "om",
    texto: String(pq.pregunta ?? "").trim(),
    puntos: Number(pq.puntos) || 1,
    requerida: pq.ajustes?.answer_required !== "0",
    mezclar: pq.ajustes?.randomize_question === "1",
    explicacion: String(pq.explicacion ?? "").trim(),
    opciones: isVf && !opciones.length ? ["Verdadero", "Falso"] : opciones,
    correctas,
    pares: [],
    modelo: "",
  };
};

const mapExam = (ex) => {
  if (!ex) {
    return {
      habilitado: false,
      aprobatoria: 80,
      intentos: 1,
      tiempo: 30,
      maxPreg: 0,
      desbloqueo: "",
      cierre: "",
      layout: "todas",
      orden: "aleatorio",
      lcAbierta: 2000,
      retro: "defecto",
      calculo: "mas_alta",
      titulo: "Examen final",
      preguntas: [],
    };
  }
  const op = ex.opciones || {};
  /* En la exportación de Tutor LMS los tiempos vienen como "10 seconds" / "30 seconds" por error de captura; se importan como minutos. */
  const rawTime = Number(op.time_limit?.time_value) || 30;
  return {
    habilitado: true,
    aprobatoria: Number(op.passing_grade) || 80,
    intentos: Number(op.attempts_allowed) || 1,
    tiempo: rawTime,
    maxPreg: Number(op.max_questions_for_answer) || 0,
    desbloqueo: op.content_drip_settings?.unlock_date || "",
    cierre: "",
    layout: op.question_layout_view === "single_question" ? "una" : "todas",
    orden: op.questions_order === "rand" ? "aleatorio" : "fijo",
    lcAbierta: Number(op.open_ended_answer_characters_limit) || 2000,
    retro: op.feedback_mode === "reveal" ? "inmediata" : "defecto",
    calculo: "mas_alta",
    titulo: String(ex.titulo || "Examen final").trim(),
    preguntas: (ex.preguntas || []).map(mapQuestion),
  };
};

const rows = tutorCursos.map((tc) => {
  const slug = WP_TO_CATALOG[tc.id] || tc.slug;
  const cat = catalogBySlug.get(slug);
  const portada = tc.imagen ? (storageUrls[tc.imagen] ?? cat?.img ?? null) : (cat?.img ?? null);
  const modulos = (tc.topics || [])
    .filter((t) => (t.lecciones || []).length > 0)
    .map((t) => ({
      nombre: String(t.titulo || "Módulo").trim(),
      lecciones: (t.lecciones || []).map((l) => ({
        titulo: String(l.titulo || "Lección").trim(),
        video: {
          lib: String(l.bunny_library_id || ""),
          vid: String(l.bunny_video_id || ""),
        },
        dur: "",
        adjuntos: (l.archivos || []).map((a) => ({
          nombre: String(a.nombre_original || a.archivo.split("/").pop() || "archivo"),
          tam: (Number(a.kb) || 0) * 1024,
          key: storageUrls[a.archivo] || a.archivo,
        })),
        desbloqueo: "",
      })),
    }));

  const ex = examByCursoId.get(tc.id);
  const precio = tc.tipo_precio === "free" ? 0 : (Number(tc.precio_oferta) || Number(tc.precio_regular) || cat?.price || 0);
  const precioRegular = tc.tipo_precio === "free" ? 0 : (Number(tc.precio_regular) || cat?.was || precio);
  const tipo = precio > 0 || (cat?.cat || "").includes("Diplomado") ? "Diplomado" : "Curso";

  return {
    id: `wp-${tc.id}`,
    marca: "kiron",
    wp_id: tc.id,
    slug,
    titulo: cat?.title || tc.titulo,
    titulo_en: "",
    tipo,
    categoria: cat?.cat || "Cursos",
    instructor: "",
    nivel: "",
    precio_regular: precioRegular,
    precio,
    estado: "publicado",
    fecha: "09/12/2026",
    fecha_prog: "",
    descripcion: String(tc.descripcion_html || tc.descripcion || "").trim(),
    portada,
    modulos,
    examen: mapExam(ex),
    rating: cat?.rating ?? 0,
    reviews: cat?.reviews ?? 0,
    tone: cat?.tone ?? "a",
  };
});

let sql = `-- Generado por scripts/importar-cursos-tutor.mjs desde ${SRC}.\n`;
sql += `begin;\n`;
for (const r of rows) {
  sql += `insert into public.academia_cursos (id, marca, wp_id, slug, titulo, titulo_en, tipo, categoria, instructor, nivel, precio_regular, precio, estado, fecha, fecha_prog, descripcion, portada, modulos, examen, rating, reviews, tone)\n`;
  sql += `values (${q(r.id)}, ${q(r.marca)}, ${r.wp_id}, ${q(r.slug)}, ${q(r.titulo)}, ${q(r.titulo_en)}, ${q(r.tipo)}, ${q(r.categoria)}, ${q(r.instructor)}, ${q(r.nivel)}, ${r.precio_regular}, ${r.precio}, ${q(r.estado)}, ${q(r.fecha)}, ${q(r.fecha_prog)}, ${q(r.descripcion)}, ${q(r.portada)}, ${jsonLiteral(r.modulos)}, ${jsonLiteral(r.examen)}, ${r.rating}, ${r.reviews}, ${q(r.tone)})\n`;
  sql += `on conflict (id) do update set\n`;
  sql += `  titulo = excluded.titulo, tipo = excluded.tipo, categoria = excluded.categoria, precio_regular = excluded.precio_regular, precio = excluded.precio,\n`;
  sql += `  descripcion = excluded.descripcion, portada = excluded.portada, modulos = excluded.modulos, examen = excluded.examen, rating = excluded.rating, reviews = excluded.reviews, tone = excluded.tone;\n\n`;
}
sql += `commit;\n`;

writeFileSync(join("supabase", "cursos-seed.sql"), sql);

const totalMods = rows.reduce((s, r) => s + r.modulos.length, 0);
const totalLessons = rows.reduce((s, r) => s + r.modulos.reduce((a, m) => a + m.lecciones.length, 0), 0);
const totalAtt = rows.reduce((s, r) => s + r.modulos.reduce((a, m) => a + m.lecciones.reduce((b, l) => b + l.adjuntos.length, 0), 0), 0);
const totalExams = rows.filter((r) => r.examen.preguntas.length > 0).length;
const totalQs = rows.reduce((s, r) => s + r.examen.preguntas.length, 0);
console.log(`supabase/cursos-seed.sql generado: ${rows.length} cursos, ${totalMods} módulos, ${totalLessons} lecciones, ${totalAtt} adjuntos, ${totalExams} exámenes (${totalQs} preguntas).`);
