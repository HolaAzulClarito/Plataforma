/* Reglas del LMS v2.4, portadas de legacy/assets/js/app.js.
   Estructura tomada del uso real de Tutor LMS: curso -> módulos (temas) -> lecciones.
   - Los módulos solo agrupan lecciones. No hay examen por módulo: el curso tiene un solo examen, al final.
   - El precio de un curso es informativo. El acceso lo da únicamente una inscripción "approved".
   - Constancia = todas las lecciones completas Y examen final aprobado.
   - Una lección se completa al llegar el video al 100 % o cuando el alumno marca la casilla "Visto" (ADR-010).
   - Una lección sin video está pendiente de grabación: el curso se puede publicar así, pero la lección no se puede
     completar y el examen final no se abre hasta que todas estén completas (ADR-010). */

import type { Course, CourseModule, CourseState, EditorCourse, EditorLesson, EditorQuestion, EnrollmentState, ExamConfig, GradeCalc, Question, AnswerResult } from "./types";

export const EXAM_DEFAULTS: ExamConfig = {
  habilitado: true,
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
};

export const GRADE_CALC_LABEL: Record<GradeCalc, string> = {
  mas_alta: "Calificación más alta",
  promedio: "Promedio de los intentos",
  primer_intento: "Primer intento",
  ultimo_intento: "Último intento",
};

export const COURSE_STATE_LABEL: Record<CourseState, string> = {
  publicado: "Publicado",
  borrador: "Borrador",
  programado: "Programado",
  privado: "Privado",
  papelera: "Papelera",
};

export const examConfig = (override?: Partial<ExamConfig>): ExamConfig => ({ ...EXAM_DEFAULTS, ...override });

/* Número de lecciones reales (sin contar el examen final).
   Course.lessons cuenta las lecciones MÁS el examen final, así que `lessons: 1` es un curso de solo examen final
   (0 lecciones). Es un caso válido e intencional (ADR-005): el examen se abre al inscribirse y la constancia solo
   exige aprobarlo. Por eso se usa `|| 12` (dato ausente) y no `Math.max(1, ...)`: no lo "corrijas". */
export const lessonCount = (c: Pick<Course, "lessons"> | undefined): number => (c?.lessons || 12) - 1;

/* Divide las lecciones de un curso en módulos de tamaño parecido. */
export const courseModules = (c: Pick<Course, "lessons">): CourseModule[] => {
  const L = lessonCount(c);
  const k = L >= 12 ? 4 : L >= 4 ? 2 : 1;
  const size = Math.ceil(L / k) || 1;
  return Array.from({ length: k }, (_, i) => ({
    k: i + 1,
    from: i * size,
    to: Math.min(L, (i + 1) * size) - 1,
  })).filter((m) => m.from <= m.to);
};

export const lessonsDone = (done: readonly number[], c: Pick<Course, "lessons"> | undefined): boolean =>
  done.length >= lessonCount(c);

/* Desbloqueo por fecha (Content Drip mínimo). Devuelve la fecha ISO si la lección sigue bloqueada, o "". */
export interface DripRule {
  from: number;
  fecha: string;
}

export const dripDate = (
  rule: DripRule | undefined,
  c: Pick<Course, "lessons"> | undefined,
  i: number,
  todayIso: string,
): string => (rule && i >= rule.from && i < lessonCount(c) && todayIso < rule.fecha ? rule.fecha : "");

/* Siguiente lección pendiente y desbloqueada; -1 si ya terminó todas. */
export const nextLesson = (
  c: Pick<Course, "lessons"> | undefined,
  done: readonly number[],
  isLocked: (i: number) => boolean = () => false,
): number => {
  const L = lessonCount(c);
  for (let i = 0; i < L; i++) if (!done.includes(i) && !isLocked(i)) return i;
  if (done.length >= L) return -1;
  for (let i = 0; i < L; i++) if (!done.includes(i)) return i;
  return -1;
};

export const progressPct = (completed: number, c: Pick<Course, "lessons">): number =>
  Math.min(100, Math.round((completed / (c.lessons || 12)) * 100));

/* Intentos permitidos: los del examen (0 = sin límite) más los adicionales que autoriza la administración. */
export const maxAttempts = (base: number, extra = 0): number => (base ? base + extra : Infinity);

export const isPassing = (nota: number, aprobatoria: number): boolean => nota * 10 >= aprobatoria;

/* Calificación final según la regla del examen. */
export const finalGrade = (notas: readonly number[], calc: GradeCalc): number | undefined => {
  if (!notas.length) return undefined;
  const v =
    calc === "promedio"
      ? notas.reduce((x, y) => x + y, 0) / notas.length
      : calc === "primer_intento"
        ? notas[0]!
        : calc === "ultimo_intento"
          ? notas[notas.length - 1]!
          : Math.max(...notas);
  return Math.round(v * 10) / 10;
};

/* Aprobación del curso por nota final (ADR-006): el examen final se aprueba si la calificación final, calculada con la
   regla del examen, alcanza la aprobatoria. Con "mas_alta" equivale a "algún intento aprobado". */
export const examPassed = (notas: readonly number[], calc: GradeCalc, aprobatoria: number): boolean => {
  const f = finalGrade(notas, calc);
  return f !== undefined && isPassing(f, aprobatoria);
};

/* ¿Puede el alumno aprobar todavía con `left` intentos más (en el mejor caso, 10 en cada uno)? (ADR-006)
   - Sin intentos previos o con "mas_alta"/"ultimo_intento": sí, si le queda al menos un intento.
   - "primer_intento": la nota ya quedó fija con el primer intento; ningún intento más cambia el resultado.
   - "promedio": depende de cuántos intentos le queden; sin límite, siempre puede llegar. */
export const canStillPass = (notas: readonly number[], calc: GradeCalc, aprobatoria: number, left = 1): boolean => {
  if (left <= 0) return false;
  if (examPassed(notas, calc, aprobatoria)) return true;
  if (!notas.length) return isPassing(10, aprobatoria);
  if (calc === "primer_intento") return false;
  if (calc !== "promedio") return isPassing(10, aprobatoria);
  if (left === Infinity) return isPassing(10, aprobatoria);
  return examPassed([...notas, ...Array.from({ length: left }, () => 10)], calc, aprobatoria);
};

/* Califica un intento. answers: índice de pregunta -> opciones elegidas. */
export const gradeAnswers = (
  questions: readonly Question[],
  answers: ReadonlyArray<{ i: number; v: number[] }>,
): { nota: number; ans: AnswerResult[] } => {
  const ans = answers.map(({ i, v }) => {
    const q = questions[i];
    const ok = !!q && v.length === q.c.length && v.every((y) => q.c.includes(y));
    return { i, v, ok };
  });
  const nota = ans.length ? Math.round((ans.filter((a) => a.ok).length / ans.length) * 100) / 10 : 0;
  return { nota, ans };
};

/* Fecha efectiva de baja de una inscripción (ISO AAAA-MM-DD).
   Cuando el curso cierra (courseCloseIso), todos los alumnos pierden acceso ese día sin importar cuándo se inscribieron.
   En inscripciones manuales puede haber además una fecha individual (enrollmentExpiryIso); si existen ambas, vence en la más temprana. */
export const effectiveExpiryDate = (courseCloseIso?: string | null, enrollmentExpiryIso?: string | null): string | null => {
  const c = courseCloseIso?.trim() || "";
  const e = enrollmentExpiryIso?.trim() || "";
  if (c && e) return c <= e ? c : e;
  return c || e || null;
};

/* true si la fecha de baja (ISO AAAA-MM-DD) ya llegó o pasó respecto a hoy (todayIso). */
export const isEnrollmentExpired = (expiryIso: string | null | undefined, todayIso: string): boolean =>
  Boolean(expiryIso && todayIso >= expiryIso);

/* Control único de acceso vigente a un curso: inscripción aprobada y fecha de baja no cumplida. */
export const hasActiveCourseAccess = (
  st: EnrollmentState | undefined,
  courseCloseIso: string | null | undefined,
  enrollmentExpiryIso: string | null | undefined,
  todayIso: string,
): boolean => st === "approved" && !isEnrollmentExpired(effectiveExpiryDate(courseCloseIso, enrollmentExpiryIso), todayIso);

/* Un curso es visible al público si está publicado, o programado con fecha cumplida. */
export const courseIsPublic = (state: CourseState = "publicado", fecha: string | undefined, todayIso: string): boolean =>
  state === "publicado" || (state === "programado" && !!fecha && fecha <= todayIso);

/* Duración de ejemplo del video de una lección (determinista por curso e índice). */
export const lessonDuration = (slug: string, i: number): string => {
  let h = 7;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  h = (h + (i + 1) * 2654435761) >>> 0;
  const s = 420 + (h % 1380);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/* Promedio ponderado de calificación de los cursos con reseñas. */
export const averageRating = (courses: readonly Pick<Course, "rating" | "reviews">[]): string => {
  const r = courses.filter((c) => c.reviews);
  const total = r.reduce((a, c) => a + c.reviews, 0);
  return total ? (r.reduce((a, c) => a + c.rating * c.reviews, 0) / total).toFixed(1) : "0.0";
};

/* ---------- Reglas v2.5 (API) ---------- */

/* Intentos que le quedan al alumno; Infinity si el examen no tiene límite. */
export const attemptsLeft = (max: number, used: number): number => (max === Infinity ? Infinity : Math.max(0, max - used));

/* La constancia exige las dos condiciones: todas las lecciones al 100 % y el examen final aprobado. */
export const canIssueCertificate = (allLessonsDone: boolean, examPassed: boolean): boolean => allLessonsDone && examPassed;

/* Días sin entrar a partir de los cuales un alumno se considera inactivo en reportes y calificaciones. */
export const INACTIVE_DAYS = 30;

/* Extrae librería e ID de un video de Bunny Stream (URL de embed/play o "librería/ID"). */
export const bunnyIds = (s: string | undefined): { lib: string; vid: string } | null => {
  const t = String(s ?? "");
  const m = /(?:iframe|player)\.mediadelivery\.net\/(?:embed|play)\/(\d+)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(t);
  if (m) return { lib: m[1]!, vid: m[2]!.toLowerCase() };
  const g = /^\s*(\d+)\s*[/:,\s]\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*$/i.exec(t);
  return g ? { lib: g[1]!, vid: g[2]!.toLowerCase() } : null;
};

export const DURATION_RE = /^\d{1,3}:\d{2}(:\d{2})?$/;

/* Lección pendiente de grabación: todavía no tiene video de Bunny (ADR-010). Las clases en vivo se graban y el video
   llega después; mientras tanto el alumno ve "Grabación disponible próximamente" y no la puede completar. */
export const lessonIsPending = (l: Pick<EditorLesson, "video">): boolean => !l.video.lib;

/* Pendientes que impiden publicar un curso del editor. Lista vacía = se puede publicar.
   Las lecciones sin video NO impiden publicar (quedan pendientes de grabación, ADR-010); la que ya tiene video sí
   necesita su duración. Un curso sin lecciones es válido: es un curso de solo examen final (ADR-005). */
export const editorIssues = (c: Pick<EditorCourse, "modulos" | "examen">): string[] => {
  const p: string[] = [];
  c.modulos.forEach((m, a) =>
    m.lecciones.forEach((l) => {
      const w = `Módulo ${a + 1} · ${l.titulo}`;
      if (!lessonIsPending(l) && !DURATION_RE.test(l.dur || "")) p.push(`${w}: falta la duración del video`);
    }),
  );
  if (c.examen.habilitado !== false) {
    const w = `Cierre · ${c.examen.titulo}`;
    if (!c.examen.preguntas.length) p.push(`${w}: sin preguntas`);
    else if (!gradableQuestions(c.examen.preguntas).length) p.push("El examen final no tiene preguntas que se califiquen solas");
    c.examen.preguntas.forEach((q, k) => {
      const n = k + 1;
      if (!q.texto.trim()) p.push(`${w}: la pregunta ${n} no tiene texto`);
      if ((q.tipo === "om" || q.tipo === "rm") && (!q.correctas.length || q.opciones.filter((o) => o.trim()).length < 2))
        p.push(`${w}: la pregunta ${n} necesita al menos dos opciones y una correcta`);
      if (q.tipo === "vf" && q.correctas.length !== 1) p.push(`${w}: la pregunta ${n} necesita marcar verdadero o falso`);
      if (q.tipo === "rel" && q.pares.some((x) => !x[0].trim() || !x[1].trim())) p.push(`${w}: la pregunta ${n} tiene parejas incompletas`);
    });
  }
  return p;
};

/* Convierte las preguntas del editor en preguntas calificables automáticamente.
   Relacionar columnas y respuesta abierta las califica el equipo, así que no entran al examen automático. */
export const gradableQuestions = (qs: readonly EditorQuestion[]): Question[] =>
  qs.flatMap((q): Question[] => {
    if (q.tipo === "vf") return [{ t: "vf", q: q.texto, o: ["Verdadero", "Falso"], c: q.correctas.slice(0, 1) }];
    if (q.tipo === "om" || q.tipo === "rm") return [{ t: q.tipo, q: q.texto, o: q.opciones, c: q.correctas }];
    return [];
  });
