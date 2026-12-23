/* Examen final: un solo examen por curso (ADR-005). El servidor elige las preguntas, mide el tiempo y califica. */
import { randomUUID } from "node:crypto";
import {
  attemptsLeft,
  canIssueCertificate,
  canStillPass,
  examPassed,
  GRADE_CALC_LABEL,
  EXAM_GRACE_SECONDS,
  finalGrade,
  gradeAnswers,
  inRange,
  isoToMx,
  isPassing,
  lessonsDone,
  maxAttempts,
  mxToIso,
  type AnswerDetail,
  type AttemptDetail,
  type AttemptRequest,
  type AttemptRequestRow,
  type AttemptRow,
  type DateRange,
  type ExamResult,
  type ExamSession,
  type ExamStatus,
  type ExamSubmitRequest,
  type Question,
} from "@kiron/shared";
import { db, nextId, type AttemptRecord } from "../../store";
import { hoyIso, hoyMx, now } from "../../lib/clock";
import { badRequest, conflict, forbidden, notFound } from "../../lib/http";
import { courseTitle, examOf, getCourse, isVisible, lessonPending, lessonsOf, type CourseRef } from "../cursos/service";
import { hasApprovedEnrollment } from "../inscripciones/service";
import { awardRule } from "../club/service";
import { certificateFor, emitirConstanciaCurso, summary, tieneConstanciaCurso } from "../constancias/service";
import { coincide, conPersona } from "../academia/personas";

const key = (u: string, s: string) => `${u}|${s}`;

/* Curso visible + inscripción aprobada. Sin esto no hay contenido, avance ni examen. */
export const requireAccess = (u: string, slug: string): CourseRef => {
  const r = getCourse(slug);
  if (!isVisible(r)) throw notFound("Curso no disponible");
  if (!hasApprovedEnrollment(u, slug)) throw forbidden("Necesitas una inscripción aprobada para entrar a este curso");
  return r;
};

export const attemptsOf = (u: string, s: string): AttemptRecord[] =>
  db()
    .intentos.filter((a) => a.u === u && a.s === s)
    .sort((a, b) => a.n - b.n);

/* Cierra como no aprobados (0.0) los intentos abiertos cuyo tiempo ya venció, con la tolerancia de red. */
const expireStale = (u: string, s: string): void => {
  const t = now().getTime();
  for (const a of attemptsOf(u, s))
    if (a.estado === "en_curso" && a.venceEn !== null && t > a.venceEn + EXAM_GRACE_SECONDS * 1000) {
      a.estado = "expirado";
      a.nota = 0;
      a.ok = false;
      a.t = Math.round((a.venceEn - (a.iniciadaEn ?? a.venceEn)) / 1000);
      a.sesion = null;
    }
};

export const maxFor = (r: CourseRef, u: string): number => maxAttempts(examOf(r).config.intentos, db().extra[key(u, r.course.slug)] ?? 0);

/* Notas de los intentos cerrados (calificados o expirados en 0.0), en orden. */
const closedNotes = (u: string, s: string): number[] =>
  attemptsOf(u, s)
    .filter((a) => a.estado !== "en_curso")
    .map((a) => a.nota);

/* Examen final aprobado por NOTA FINAL según la regla de cálculo del examen (ADR-006), no por "algún intento aprobado". */
export const isPassedRef = (r: CourseRef, u: string): boolean => {
  const { calculo, aprobatoria } = examOf(r).config;
  return examPassed(closedNotes(u, r.course.slug), calculo, aprobatoria);
};

export const isPassed = (u: string, s: string): boolean => isPassedRef(getCourse(s), u);

export const finalNoteOf = (r: CourseRef, u: string): number | null => finalGrade(closedNotes(u, r.course.slug), examOf(r).config.calculo) ?? null;

/* ¿Un intento adicional autorizado podría cambiar el resultado? (ADR-006: con "primer_intento" reprobado, no.) */
const extraCanHelp = (r: CourseRef, u: string, left: number): boolean => {
  const { calculo, aprobatoria } = examOf(r).config;
  return canStillPass(closedNotes(u, r.course.slug), calculo, aprobatoria, (left === Infinity ? 0 : left) + 1);
};

const doneOf = (u: string, s: string): number[] => db().avance.find((a) => a.u === u && a.s === s)?.done ?? [];

const publicSession = (r: CourseRef, a: AttemptRecord, max: number): ExamSession => {
  const { config, preguntas } = examOf(r);
  return {
    id: a.sesion!,
    intento: a.n,
    intentosMax: max === Infinity ? null : max,
    layout: config.layout,
    /* Nunca se envía "c" (respuestas correctas). */
    preguntas: a.preguntas.flatMap((i) => {
      const q = preguntas[i];
      return q ? [{ i, t: q.t, q: q.q, o: q.o }] : [];
    }),
    iniciadaEn: new Date(a.iniciadaEn!).toISOString(),
    venceEn: a.venceEn === null ? null : new Date(a.venceEn).toISOString(),
  };
};

export const examStatus = (r: CourseRef, u: string): ExamStatus => {
  const s = r.course.slug;
  expireStale(u, s);
  const { config, preguntas } = examOf(r);
  const list = attemptsOf(u, s);
  const max = maxFor(r, u);
  const used = list.length;
  const passed = isPassedRef(r, u);
  const open = list.find((a) => a.estado === "en_curso");
  const req = db().solicitudes.filter((x) => x.u === u && x.s === s).at(-1);
  const left = attemptsLeft(max, used);
  const notas = closedNotes(u, s);
  const base = {
    config,
    preguntas: config.maxPreg ? Math.min(config.maxPreg, preguntas.length) : preguntas.length,
    intentosUsados: used,
    intentosMax: max === Infinity ? null : max,
    intentosRestantes: left === Infinity ? null : left,
    notaFinal: finalNoteOf(r, u),
    aprobado: passed,
    abreEl: "",
    solicitud: req?.estado ?? null,
    puedeSolicitar: false,
    sesion: null,
  };
  if (passed) return { ...base, estado: "aprobado", motivo: "Ya aprobaste el examen final" };
  if (open) return { ...base, estado: "en_curso", motivo: "Tienes un intento en curso", sesion: publicSession(r, open, max) };
  if (config.habilitado === false) return { ...base, estado: "bloqueado", motivo: "El examen final está deshabilitado temporalmente" };
  if (!lessonsDone(doneOf(u, s), r.course)) {
    /* Con clases pendientes de grabación el examen espera a que estén todas y el alumno las termine (ADR-010). */
    const faltanGrabaciones = Array.from({ length: lessonsOf(r) }, (_, i) => i).some((i) => lessonPending(r, i) && !doneOf(u, s).includes(i));
    const motivo = faltanGrabaciones
      ? "El examen final se abre cuando estén todas las grabaciones y termines todas las lecciones"
      : "Termina todas las lecciones para presentar el examen final";
    return { ...base, estado: "bloqueado", motivo };
  }
  if (config.desbloqueo && hoyIso() < config.desbloqueo)
    return { ...base, estado: "programado", abreEl: config.desbloqueo, motivo: `El examen final se abre el ${isoToMx(config.desbloqueo)}` };
  if (config.cierre && hoyIso() > config.cierre)
    return { ...base, estado: "bloqueado", motivo: `El examen final cerró el ${isoToMx(config.cierre)}` };
  /* Un examen sin preguntas calificables nunca está "disponible" (el editor no deja publicarlo así; esto cubre datos viejos). */
  if (!preguntas.length) return { ...base, estado: "bloqueado", motivo: "El examen final todavía no tiene preguntas" };
  if (left <= 0 || !canStillPass(notas, config.calculo, config.aprobatoria, left)) {
    const helps = extraCanHelp(r, u, left);
    const puedeSolicitar = helps && req?.estado !== "pendiente";
    const regla = GRADE_CALC_LABEL[config.calculo];
    const motivo = !helps
      ? `Con la regla "${regla}", tu calificación final ya no puede llegar a la aprobatoria.`
      : left > 0
        ? `Con la regla "${regla}", los intentos que te quedan no alcanzan la aprobatoria. La administración puede autorizar un intento adicional.`
        : `Usaste ${used} de ${max} intentos. La administración puede autorizar un intento adicional.`;
    return { ...base, estado: "sin_intentos", puedeSolicitar, motivo };
  }
  return { ...base, estado: "disponible", motivo: "Tu examen final está listo" };
};

export const getExamStatus = async (u: string, slug: string): Promise<ExamStatus> => examStatus(requireAccess(u, slug), u);

const shuffle = <T>(a: T[]): T[] => {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b;
};

export const startExam = async (u: string, slug: string): Promise<ExamSession> => {
  const r = requireAccess(u, slug);
  const st = examStatus(r, u);
  if (st.estado === "en_curso") return st.sesion!;
  if (st.estado !== "disponible") throw conflict(st.motivo, { estado: st.estado });
  const { config, preguntas } = examOf(r);
  let idx = preguntas.map((_, i) => i);
  if (config.orden === "aleatorio") idx = shuffle(idx);
  if (config.maxPreg) idx = idx.slice(0, config.maxPreg);
  const t0 = now().getTime();
  const a: AttemptRecord = {
    id: nextId(db().intentos),
    u,
    s: slug,
    n: st.intentosUsados + 1,
    f: hoyMx(),
    nota: 0,
    ok: false,
    t: 0,
    estado: "en_curso",
    ans: null,
    preguntas: idx,
    sesion: randomUUID(),
    iniciadaEn: t0,
    venceEn: config.tiempo ? t0 + config.tiempo * 60_000 : null,
  };
  db().intentos.push(a);
  return publicSession(r, a, maxFor(r, u));
};

const detailOf = (qs: readonly Question[], ans: { i: number; v: number[]; ok: boolean }[]): AnswerDetail[] =>
  ans.map(({ i, v, ok }) => {
    const q = qs[i];
    if (!q) return { i, q: "Pregunta eliminada del examen", elegidas: [], correctas: [], ok };
    return { i, q: q.q, elegidas: v.map((j) => q.o[j] ?? ""), correctas: q.c.map((j) => q.o[j] ?? ""), ok };
  });

export const submitExam = async (u: string, slug: string, body: ExamSubmitRequest): Promise<ExamResult> => {
  const r = requireAccess(u, slug);
  const a = attemptsOf(u, slug).find((x) => x.sesion === body.sesion);
  if (!a || a.estado !== "en_curso") throw conflict("Este intento ya se cerró o no existe");
  const { config, preguntas } = examOf(r);
  const t = now().getTime();
  if (a.venceEn !== null && t > a.venceEn + EXAM_GRACE_SECONDS * 1000) {
    expireStale(u, slug);
    throw conflict("Se agotó el tiempo del examen. El intento quedó como no aprobado.", { estado: "expirado" });
  }
  /* Validación contra las preguntas que le tocaron: índices conocidos, opciones existentes, una sola en om/vf. */
  const asked = new Set(a.preguntas);
  const given = new Map<number, number[]>();
  for (const { i, v } of body.respuestas) {
    const q = preguntas[i];
    if (!asked.has(i) || !q) throw badRequest("Hay respuestas de preguntas que no forman parte de tu examen");
    const opts = [...new Set(v)];
    if (opts.some((j) => j >= q.o.length) || (q.t !== "rm" && opts.length > 1)) throw badRequest("Hay respuestas con opciones no válidas");
    given.set(i, opts);
  }
  const { nota, ans } = gradeAnswers(
    preguntas,
    a.preguntas.map((i) => ({ i, v: given.get(i) ?? [] })),
  );
  const limit = config.tiempo ? config.tiempo * 60 : Infinity;
  a.estado = "calificado";
  a.nota = nota;
  a.ok = isPassing(nota, config.aprobatoria);
  a.t = Math.max(1, Math.min(limit, Math.round((t - (a.iniciadaEn ?? t)) / 1000)));
  a.f = hoyMx();
  a.ans = ans;
  a.sesion = null;

  let puntos = 0;
  let constancia = null;
  /* La constancia depende de la nota final del curso (ADR-006), no solo de este intento. */
  if (canIssueCertificate(lessonsDone(doneOf(u, slug), r.course), isPassedRef(r, u)) && !certificateFor(u, slug)) {
    const cert = await emitirConstanciaCurso(u, r.course.price ? "diplomado" : "curso", slug, r.course.title);
    constancia = summary(cert);
    puntos = awardRule(u, "curso", `Curso terminado: ${r.course.title}`);
  }
  const max = maxFor(r, u);
  const left = attemptsLeft(max, attemptsOf(u, slug).length);
  return {
    intento: { n: a.n, nota: a.nota, ok: a.ok, t: a.t, f: a.f },
    aprobatoria: config.aprobatoria,
    notaFinal: finalNoteOf(r, u) ?? nota,
    calculo: config.calculo,
    intentosRestantes: left === Infinity ? null : left,
    constancia,
    puntos,
    detalle: db().ajustes.ocultar ? null : detailOf(preguntas, ans),
  };
};

/* ---------- Intentos adicionales ---------- */

export const requestExtraAttempt = async (u: string, slug: string): Promise<AttemptRequest> => {
  const r = requireAccess(u, slug);
  const st = examStatus(r, u);
  if (st.estado !== "sin_intentos") throw conflict("Solo puedes pedir un intento adicional cuando agotaste tus intentos");
  if (st.solicitud === "pendiente") throw conflict("Ya enviaste una solicitud; te avisamos cuando la revisen");
  if (!st.puedeSolicitar) throw conflict("Con la regla de calificación de este examen, un intento adicional no cambiaría tu resultado");
  const req: AttemptRequest = { id: nextId(db().solicitudes), u, s: slug, estado: "pendiente", f: hoyMx() };
  db().solicitudes.unshift(req);
  return req;
};

export const listRequests = async (): Promise<AttemptRequestRow[]> =>
  (await conPersona(db().solicitudes)).map(({ correo: _c, ...x }) => ({ ...x, titulo: courseTitle(x.s) }));

export const resolveRequest = async (id: number, autorizar: boolean): Promise<AttemptRequestRow> => {
  const req = db().solicitudes.find((x) => x.id === id);
  if (!req) throw notFound("Solicitud no encontrada");
  if (req.estado !== "pendiente") throw conflict("Esta solicitud ya se resolvió");
  req.estado = autorizar ? "autorizado" : "rechazado";
  if (autorizar) db().extra[key(req.u, req.s)] = (db().extra[key(req.u, req.s)] ?? 0) + 1;
  const [fila] = await conPersona([req]);
  return { ...req, nombre: fila!.nombre, titulo: courseTitle(req.s) };
};

/* ---------- Intentos (administración) ---------- */

const rowOf = (a: AttemptRecord & { nombre: string }): AttemptRow => ({
  id: a.id,
  u: a.u,
  nombre: a.nombre,
  s: a.s,
  titulo: courseTitle(a.s),
  n: a.n,
  f: a.f,
  nota: a.nota,
  ok: a.ok,
  t: a.t,
  conDetalle: Boolean(a.ans?.length || a.detalleHistorico?.length),
  conConstancia: !!certificateFor(a.u, a.s),
});

export interface AttemptFilter {
  curso?: string;
  q?: string;
  rango?: DateRange;
}

export const listAttempts = async (f: AttemptFilter): Promise<AttemptRow[]> => {
  const certKeys = new Set(db().constancias.map((c) => `${c.u}|${c.ref}`));
  return (await conPersona(db().intentos.filter((a) => a.estado !== "en_curso" && (!f.curso || a.s === f.curso) && inRange(a.f, f.rango ?? ""))))
    .filter((a) => coincide(a, f.q ?? ""))
    .sort((a, b) => mxToIso(b.f).localeCompare(mxToIso(a.f)) || b.id - a.id)
    .map((a) => ({
      id: a.id,
      u: a.u,
      nombre: a.nombre,
      s: a.s,
      titulo: courseTitle(a.s),
      n: a.n,
      f: a.f,
      nota: a.nota,
      ok: a.ok,
      t: a.t,
      conDetalle: Boolean(a.ans?.length || a.detalleHistorico?.length),
      conConstancia: certKeys.has(`${a.u}|${a.s}`),
    }));
};

/* Detalle con respuestas correctas: solo la administración lo ve. */
export const attemptDetail = async (id: number): Promise<AttemptDetail> => {
  const a = db().intentos.find((x) => x.id === id && x.estado !== "en_curso");
  if (!a) throw notFound("Intento no encontrado");
  const r = getCourse(a.s);
  const [conNombre] = await conPersona([a]);
  const respuestas = a.ans?.length ? detailOf(examOf(r).preguntas, a.ans) : (a.detalleHistorico ?? []);
  return { ...rowOf(conNombre!), respuestas };
};

/* Borra un intento para que el alumno pueda iniciar un nuevo examen. Con la constancia del curso ya emitida no se borra
   ninguno de sus intentos: son el respaldo de la calificación (decisión del 17/12/2026). */
export const deleteAttempt = async (id: number): Promise<void> => {
  const list = db().intentos;
  const intento = list.find((x) => x.id === id);
  if (!intento) throw notFound("Intento no encontrado");
  if (await tieneConstanciaCurso(intento.u, intento.s)) throw conflict("El alumno ya tiene el certificado de este curso: sus intentos no se pueden borrar");
  const idx = list.indexOf(intento);
  if (idx < 0) throw notFound("Intento no encontrado");
  const [removed] = list.splice(idx, 1);
  if (removed) {
    /* Reenumera los intentos restantes del mismo alumno y curso. */
    attemptsOf(removed.u, removed.s).forEach((a, k) => {
      a.n = k + 1;
    });
  }
};
