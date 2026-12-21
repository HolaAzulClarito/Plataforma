/* Cursos: une el catálogo real (data/real/cursos.json) con los cursos creados en el editor. */
import {
  COURSE_STATE_LABEL,
  courseIsPublic,
  courseModules,
  dripDate,
  editorIssues,
  EXAM_DEFAULTS,
  examConfig,
  gradableQuestions,
  inRange,
  lessonCount,
  lessonDuration,
  lessonIsPending,
  normalize,
  type AdminCourseList,
  type AdminCourseRow,
  type Course,
  type CourseDetail,
  type CourseKind,
  type CourseModule,
  type CourseState,
  type CourseStateFilter,
  type DateRange,
  type EditorCourse,
  type ExamConfig,
  type LessonInfo,
  type Question,
} from "@kiron/shared";
import { db } from "../../store";
import { hoyIso } from "../../lib/clock";
import { badRequest, forbidden, notFound } from "../../lib/http";
import { dbCreadoEn, getCachedDbCourses, reorderDbCourses, saveDbCourse, syncDbCourses } from "./repository";

export interface CourseRef {
  course: Course;
  origen: "catalogo" | "editor";
  editor: EditorCourse | null;
  estado: CourseState;
  /* Fecha ISO de publicación programada. */
  fechaProg: string;
}

const editorLessons = (e: EditorCourse) => e.modulos.flatMap((m) => m.lecciones);

export const editorToCourse = (e: EditorCourse): Course => ({
  slug: e.slug,
  title: e.titulo,
  tipo: e.tipo,
  cat: e.categoria,
  lessons: editorLessons(e).length + 1,
  rating: e.rating ?? 0,
  reviews: e.reviews ?? 0,
  price: e.precio,
  ...(e.precioRegular > e.precio ? { was: e.precioRegular } : {}),
  tone: e.tone ?? "b",
  ...(e.portada ? { img: e.portada } : {}),
  ...(e.fechaBaja ? { fechaBaja: e.fechaBaja } : {}),
});

const refOfCatalog = (c: Course): CourseRef => {
  const st = db().estados[c.slug];
  return { course: c, origen: "catalogo", editor: null, estado: st?.estado ?? "publicado", fechaProg: st?.fecha ?? "" };
};

const refOfEditor = (e: EditorCourse): CourseRef => ({
  course: editorToCourse(e),
  origen: "editor",
  editor: e,
  estado: e.estado,
  fechaProg: e.fechaProg,
});

export const allCourses = (): CourseRef[] => {
  const fromDb = getCachedDbCourses();
  if (fromDb) return fromDb.map(refOfEditor);
  return [...db().editor.map(refOfEditor), ...db().cursos.map(refOfCatalog)];
};

export const findCourse = (slug: string): CourseRef | undefined => {
  const fromDb = getCachedDbCourses();
  if (fromDb) {
    const found = fromDb.find((x) => x.slug === slug);
    return found ? refOfEditor(found) : undefined;
  }
  const c = db().cursos.find((x) => x.slug === slug);
  if (c) return refOfCatalog(c);
  const e = db().editor.find((x) => x.slug === slug);
  return e ? refOfEditor(e) : undefined;
};

export const getCourse = (slug: string): CourseRef => {
  const r = findCourse(slug);
  if (!r) throw notFound("Curso no encontrado");
  return r;
};

export const isVisible = (r: CourseRef): boolean => courseIsPublic(r.estado, r.fechaProg, hoyIso());

export const courseTitle = (slug: string): string => findCourse(slug)?.course.title ?? slug;

export const courseCloseDate = (slug: string): string => findCourse(slug)?.course.fechaBaja ?? "";

export const courseKind = (r: CourseRef): CourseKind => (r.editor ? r.editor.tipo : r.course.price ? "Diplomado" : "Curso");

export const lessonsOf = (r: CourseRef): number => lessonCount(r.course);

export const modulesOf = (r: CourseRef): CourseModule[] => {
  if (!r.editor) return courseModules(r.course);
  const out: CourseModule[] = [];
  let from = 0;
  r.editor.modulos.forEach((m, k) => {
    if (m.lecciones.length) out.push({ k: k + 1, nombre: m.nombre, from, to: from + m.lecciones.length - 1 });
    from += m.lecciones.length;
  });
  return out;
};

/* Lección sin video en un curso del editor: pendiente de grabación (ADR-010). Los cursos del catálogo que no se han
   pasado al editor usan el reproductor simulado del demo, así que nunca tienen pendientes. */
export const lessonPending = (r: CourseRef, i: number): boolean => {
  if (!r.editor) return false;
  const l = editorLessons(r.editor)[i];
  return !!l && lessonIsPending(l);
};

/* Fecha ISO hasta la que la lección sigue bloqueada, o "". */
export const lessonLockedUntil = (r: CourseRef, i: number): string => {
  if (r.editor) {
    const d = editorLessons(r.editor)[i]?.desbloqueo ?? "";
    return d && hoyIso() < d ? d : "";
  }
  return dripDate(db().drip[r.course.slug], r.course, i, hoyIso());
};

export const lessonInfo = (r: CourseRef, withVideo = false): LessonInfo[] => {
  const mods = modulesOf(r);
  const ed = r.editor ? editorLessons(r.editor) : null;
  return Array.from({ length: lessonsOf(r) }, (_, i) => ({
    i,
    modulo: mods.find((m) => i >= m.from && i <= m.to)?.k ?? 1,
    titulo: ed?.[i]?.titulo ?? `Lección ${String(i + 1).padStart(2, "0")}`,
    duracion: ed ? (ed[i]?.dur ?? "") : lessonDuration(r.course.slug, i),
    bloqueadaHasta: lessonLockedUntil(r, i),
    pendiente: lessonPending(r, i),
    ...(withVideo && ed?.[i]?.video.lib && ed?.[i]?.video.vid ? { video: ed[i]!.video } : {}),
    ...(withVideo && ed?.[i]?.adjuntos?.length ? { adjuntos: ed[i]!.adjuntos } : {}),
  }));
};

/* Examen final del curso: reglas y preguntas calificables. Los cursos del catálogo usan el examen de ejemplo. */
export const examOf = (r: CourseRef): { config: ExamConfig; preguntas: Question[] } => {
  if (r.editor) {
    const e = r.editor.examen;
    const cfg = Object.fromEntries((Object.keys(EXAM_DEFAULTS) as (keyof ExamConfig)[]).map((k) => [k, e[k]])) as Partial<ExamConfig>;
    return { config: examConfig(cfg), preguntas: gradableQuestions(e.preguntas) };
  }
  return { config: examConfig(db().examenes[r.course.slug]), preguntas: db().examenEjemplo };
};

export const setExamConfig = (r: CourseRef, cfg: ExamConfig): ExamConfig => {
  if (r.editor) Object.assign(r.editor.examen, cfg);
  else db().examenes[r.course.slug] = { ...cfg };
  return examOf(r).config;
};

export const hasPublishedTemplate = (slug: string): boolean =>
  db().plantillas.some((t) => t.estado === "published" && t.cursos.includes(slug));

/* ---------- Público ---------- */

/* DD/MM/AAAA → AAAA-MM-DD; "" si no viene con ese formato. */
const isoDeFecha = (f: string): string => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(f);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};

/* Fecha de creación: la que el editor guarda al crear el curso; si no hay (cursos migrados), el mes en que se subió la
   portada; y como último recurso, creado_en de Supabase (los migrados pueden compartirlo). */
const creadoDe = (r: CourseRef): string =>
  (r.editor && isoDeFecha(r.editor.fecha)) || isoDeFecha(catalogDate(r.course)) || (r.editor ? dbCreadoEn(r.editor.id).slice(0, 10) : "");

export const listPublicCourses = async (todos: boolean): Promise<Course[]> => {
  await syncDbCourses();
  return allCourses()
    .filter((r) => todos || isVisible(r))
    .map((r) => {
      const creado = creadoDe(r);
      const tipo = courseKind(r);
      return creado ? { ...r.course, tipo, creado } : { ...r.course, tipo };
    });
};

export const courseDetail = async (slug: string, opts: { admin: boolean; withSession: boolean; full?: boolean }): Promise<CourseDetail> => {
  await syncDbCourses();
  const r = getCourse(slug);
  if (!isVisible(r) && !opts.admin) throw notFound("Curso no disponible");
  const g = db().ajustes;
  const showSyllabus = opts.full || (g.resumen && (!g.login || opts.withSession));
  const { config, preguntas } = examOf(r);
  return {
    course: r.course,
    estado: r.estado,
    tipo: courseKind(r),
    origen: r.origen,
    modulos: modulesOf(r),
    temario: showSyllabus ? lessonInfo(r, !!opts.full) : null,
    instructor: r.editor?.instructor ?? "",
    descripcion: r.editor?.descripcion ?? "",
    examen: { preguntas: config.maxPreg ? Math.min(config.maxPreg, preguntas.length) : preguntas.length, aprobatoria: config.aprobatoria, intentos: config.intentos, tiempo: config.tiempo, desbloqueo: config.desbloqueo },
    constancia: hasPublishedTemplate(slug),
    /* Solo ajustes no sensibles que el alumno necesita para su vista (ADR-005, hallazgo 4 del dictamen). */
    ajustes: { enfoque: g.enfoque, marcarVisto: g.marcarVisto },
  };
};

/* ---------- Administración ---------- */

export const catalogDate = (c: Course): string => {
  /* Mes de subida de la portada: .../uploads/AAAA/MM/ (WordPress) o .../descripciones/AAAA/MM/ (Supabase Storage). */
  const m = /\/(?:uploads|descripciones)\/(\d{4})\/(\d{2})\//.exec(c.img ?? "");
  return m ? `01/${m[2]}/${m[1]}` : "";
};

const rowOf = (r: CourseRef): AdminCourseRow =>
  r.editor
    ? {
        key: "n:" + r.editor.id,
        slug: r.editor.slug,
        titulo: r.editor.titulo,
        autor: r.editor.instructor,
        tipo: r.editor.tipo,
        cat: r.editor.categoria,
        temas: r.editor.modulos.length,
        lecciones: editorLessons(r.editor).length,
        regular: r.editor.precioRegular,
        oferta: r.editor.precio,
        fecha: r.editor.fecha,
        estado: r.estado,
        fechaProg: r.fechaProg,
        nuevo: true,
        img: r.course.img ?? null,
      }
    : {
        key: "s:" + r.course.slug,
        slug: r.course.slug,
        titulo: r.course.title,
        autor: "",
        tipo: courseKind(r),
        cat: r.course.cat,
        temas: courseModules(r.course).length || 1,
        lecciones: lessonsOf(r),
        regular: r.course.was || r.course.price || 0,
        oferta: r.course.price || 0,
        fecha: catalogDate(r.course),
        estado: r.estado,
        fechaProg: r.fechaProg,
        nuevo: false,
        img: r.course.img ?? null,
      };

export interface AdminCourseFilter {
  estado?: CourseStateFilter;
  tipo?: CourseKind;
  cat?: string;
  q?: string;
  rango?: DateRange;
}

export const adminCourseList = async (f: AdminCourseFilter): Promise<AdminCourseList> => {
  await syncDbCourses();
  const all = allCourses().map(rowOf);
  const st = f.estado ?? "todos";
  const q = f.q ? normalize(f.q) : "";
  const items = all.filter(
    (r) =>
      (st === "todos" ? r.estado !== "papelera" : r.estado === st) &&
      (!f.tipo || r.tipo === f.tipo) &&
      (!f.cat || r.cat === f.cat) &&
      (!q || normalize(`${r.titulo} ${r.autor ?? ""}`).includes(q)) &&
      (!r.fecha || inRange(r.fecha, f.rango ?? "")),
  );
  const conteo = { todos: all.filter((r) => r.estado !== "papelera").length } as Record<CourseStateFilter, number>;
  (Object.keys(COURSE_STATE_LABEL) as CourseState[]).forEach((k) => {
    conteo[k] = all.filter((r) => r.estado === k).length;
  });
  return { items, conteo };
};

const validateSchedule = (estado: CourseState, fecha: string | undefined) => {
  if (estado === "programado" && !(fecha && fecha > hoyIso())) throw badRequest("Elige una fecha de publicación futura");
};

export const setCatalogState = async (slug: string, estado: CourseState, fecha?: string): Promise<AdminCourseRow> => {
  await syncDbCourses();
  const r = getCourse(slug);
  validateSchedule(estado, fecha);
  if (r.editor) {
    if ((estado === "publicado" || estado === "programado") && editorIssues(r.editor).length) throw badRequest("El curso tiene pendientes; revísalo en el editor");
    r.editor.estado = estado;
    r.editor.fechaProg = estado === "programado" ? fecha! : "";
    await saveDbCourse(r.editor);
  } else {
    db().estados[slug] = { estado, fecha: estado === "programado" ? fecha! : "" };
  }
  return rowOf(getCourse(slug));
};

export const bulkCourseState = async (claves: string[], estado: CourseState): Promise<{ actualizados: number; omitidos: number }> => {
  if (estado === "programado") throw badRequest("Programa los cursos uno por uno, con su fecha");
  await syncDbCourses();
  let actualizados = 0;
  let omitidos = 0;
  for (const key of new Set(claves)) {
    if (key.startsWith("s:")) {
      const slug = key.slice(2);
      if (!db().cursos.some((c) => c.slug === slug)) {
        omitidos++;
        continue;
      }
      db().estados[slug] = { estado, fecha: "" };
      actualizados++;
    } else if (key.startsWith("n:")) {
      const e = db().editor.find((x) => x.id === key.slice(2));
      if (!e || (estado === "publicado" && editorIssues(e).length)) {
        omitidos++;
        continue;
      }
      e.estado = estado;
      e.fechaProg = "";
      await saveDbCourse(e);
      actualizados++;
    } else omitidos++;
  }
  return { actualizados, omitidos };
};

/* Fusiona un subconjunto reordenado (p. ej. solo Diplomados o solo Cursos) dentro del orden global,
   conservando intactas las posiciones del resto de los cursos. */
const mergeSubsetOrder = (fullSlugs: string[], subset: string[]): string[] => {
  const subsetSet = new Set(subset);
  const queue = subset.filter((s) => fullSlugs.includes(s));
  let qi = 0;
  return fullSlugs.map((s) => (subsetSet.has(s) ? queue[qi++]! : s));
};

export const reorderCourses = async (slugs: string[]): Promise<{ ok: true; total: number }> => {
  await syncDbCourses();
  const unique = [...new Set(slugs)];
  const currentAll = allCourses().map((r) => r.course.slug);
  const merged = mergeSubsetOrder(currentAll, unique);
  const rank = new Map(merged.map((s, i) => [s, i]));
  const sortByRank = <T extends { slug: string }>(arr: T[]) => {
    const sorted = arr
      .map((item, idx) => ({ item, idx, r: rank.get(item.slug) ?? Number.MAX_SAFE_INTEGER }))
      .sort((a, b) => a.r - b.r || a.idx - b.idx)
      .map((x) => x.item);
    arr.splice(0, arr.length, ...sorted);
  };
  sortByRank(db().editor);
  sortByRank(db().cursos);
  await reorderDbCourses(merged);
  return { ok: true, total: unique.length };
};

export const adminPreview = async (slug: string): Promise<CourseDetail> => {
  if (!db().ajustes.adminSinInsc) throw forbidden("La vista sin inscripción está desactivada en Ajustes");
  return courseDetail(slug, { admin: true, withSession: true, full: true });
};

export const getExamConfig = async (slug: string): Promise<ExamConfig> => {
  await syncDbCourses();
  return examOf(getCourse(slug)).config;
};

export const putExamConfig = async (slug: string, cfg: ExamConfig): Promise<ExamConfig> => {
  await syncDbCourses();
  const r = getCourse(slug);
  if (db().ajustes.ocultar && cfg.retro === "revelar") throw badRequest("Con el ajuste Ocultar activo no se pueden revelar las respuestas");
  const out = setExamConfig(r, cfg);
  if (r.editor) await saveDbCourse(r.editor);
  return out;
};

export const examConfigRows = async () => {
  await syncDbCourses();
  return allCourses().map((r) => ({ slug: r.course.slug, titulo: r.course.title, config: examOf(r).config }));
};

