/* Administración de la academia: ajustes globales, calificaciones, alumnos, banco, automatizaciones y reportes. */
import {
  attemptsLeft,
  canStillPass,
  csvDocument,
  daysSince,
  effectiveExpiryDate,
  hasActiveCourseAccess,
  INACTIVE_DAYS,
  inRange,
  mxToIso,
  normalize,
  progressPct,
  type AcademyReport,
  type AcademySettings,
  type ActivationRecord,
  type ActivationReminderResult,
  type Automation,
  type AutomationUpdateRequest,
  type BankQuestion,
  type BankQuestionCreateRequest,
  type DateRange,
  type GradebookRow,
  type GradebookState,
  type HistoryEvent,
  type InactiveAccessReason,
  type InstructorReportRow,
  type ReportKind,
  type ReporteAprobados,
  type StudentOrder,
  type StudentCourse,
  type StudentDetail,
  type StudentRow,
} from "@kiron/shared";
import { db, nextId } from "../../store";
import { hoyIso, hoyMx, now } from "../../lib/clock";
import { correoRecordatorioActivacion, defaultEmailProvider, type EmailProvider } from "../../lib/email";
import { badRequest, conflict, notFound } from "../../lib/http";
import { allCourses, courseCloseDate, courseTitle, examOf, findCourse, getCourse, lessonsOf } from "../cursos/service";
import { attemptsOf, finalNoteOf, isPassedRef, maxFor } from "../examenes/service";
import { certificateFor } from "../constancias/service";
import { buildGradebookExcel } from "./excel";
import { coincide, conPersona, listaAlumnos, personasPorCorreo } from "./personas";

/* ---------- Ajustes globales ---------- */

export const getSettings = async (): Promise<AcademySettings> => db().ajustes;

export const updateSettings = async (patch: Partial<AcademySettings>): Promise<AcademySettings> => {
  const s = db();
  Object.assign(s.ajustes, patch);
  /* Con "ocultar" activo ningún examen puede revelar respuestas. */
  if (s.ajustes.ocultar) {
    for (const [k, cfg] of Object.entries(s.examenes)) if (cfg.retro === "revelar") s.examenes[k] = { ...cfg, retro: "defecto" };
    for (const e of s.editor) if (e.examen.retro === "revelar") e.examen.retro = "defecto";
  }
  return s.ajustes;
};

/* ---------- Libro de calificaciones ---------- */

const isInactive = (ultimoAcceso: string) => daysSince(ultimoAcceso, now().getTime()) > INACTIVE_DAYS;

/* Sin nombre ni correo: los agrega conPersona (personas.ts). Indexado O(N) para escalar a miles de alumnos. */
const gradebook = (curso?: string): Omit<GradebookRow, "nombre" | "correo">[] => {
  const s = db();
  const approved = new Set<string>();
  for (const e of s.inscripciones) if (e.st === "approved" && (!curso || e.s === curso)) approved.add(`${e.u}|${e.s}`);

  const attMap = new Map<string, typeof s.intentos>();
  for (const a of s.intentos) {
    if (curso && a.s !== curso) continue;
    const k = `${a.u}|${a.s}`;
    let list = attMap.get(k);
    if (!list) {
      list = [];
      attMap.set(k, list);
    }
    list.push(a);
  }

  const courseCache = new Map<string, ReturnType<typeof findCourse>>();
  const examCache = new Map<string, ReturnType<typeof examOf>>();
  const nowMs = now().getTime();
  const out: Omit<GradebookRow, "nombre" | "correo">[] = [];

  for (const p of s.avance) {
    if (curso && p.s !== curso) continue;
    const k = `${p.u}|${p.s}`;
    if (!approved.has(k)) continue;
    let r = courseCache.get(p.s);
    if (r === undefined) {
      r = findCourse(p.s);
      courseCache.set(p.s, r);
    }
    if (!r) continue;
    let ex = examCache.get(p.s);
    if (!ex) {
      ex = examOf(r);
      examCache.set(p.s, ex);
    }
    const atts = attMap.get(k) ?? [];
    const used = atts.length;
    const max = maxFor(r, p.u);
    const { calculo, aprobatoria } = ex.config;
    const notas = atts.filter((a) => a.estado !== "en_curso").map((a) => a.nota);
    const passed = isPassedRef(r, p.u);
    /* ADR-006: también es "Sin intentos" si, con la regla de cálculo, los intentos restantes ya no alcanzan. */
    const stuck = used >= max || !canStillPass(notas, calculo, aprobatoria, attemptsLeft(max, used));
    const estado: GradebookState = passed ? "Aprobado" : daysSince(p.ultimoAcceso, nowMs) > INACTIVE_DAYS ? "Inactivo" : stuck ? "Sin intentos" : "En curso";
    out.push({
      u: p.u,
      s: p.s,
      titulo: r.course.title,
      avance: progressPct(Math.min(p.done.length, lessonsOf(r)) + (passed ? 1 : 0), r.course),
      nota: passed ? finalNoteOf(r, p.u) : null,
      intentosUsados: used,
      intentosMax: max === Infinity ? null : max,
      ultimoAcceso: p.ultimoAcceso,
      estado,
    });
  }
  return out;
};

export const listGradebook = async (curso?: string): Promise<GradebookRow[]> => conPersona(gradebook(curso));

export interface GradebookExcelFilter {
  curso?: string;
  estado?: "" | GradebookState | "pendientes";
  q?: string;
}

/* Exporta el libro de calificaciones a Excel (.xlsx) respetando curso, estado y búsqueda (K-15). */
export const gradebookExcel = async (f: GradebookExcelFilter = {}): Promise<Uint8Array> => {
  if (f.curso) getCourse(f.curso);
  const all = await listGradebook(f.curso);
  const nq = normalize((f.q ?? "").trim());
  const filtered = all.filter((r) => {
    if (f.estado === "pendientes" && r.estado === "Aprobado") return false;
    if (f.estado && f.estado !== "pendientes" && r.estado !== f.estado) return false;
    if (nq && !normalize(`${r.nombre} ${r.correo}`).includes(nq)) return false;
    return true;
  });
  const rows = filtered.map((r) => ({ ...r, folio: certificateFor(r.u, r.s)?.folio ?? null }));
  return buildGradebookExcel(rows, f.curso ? courseTitle(f.curso) : undefined);
};

export const history = async (u: string, s: string): Promise<HistoryEvent[]> => {
  const r = getCourse(s);
  const e = db().inscripciones.find((x) => x.u === u && x.s === s);
  const p = db().avance.find((x) => x.u === u && x.s === s);
  if (!e && !p) throw notFound("El alumno no tiene historial en este curso");
  const ev: HistoryEvent[] = [];
  if (e) ev.push({ icono: "badge-check", texto: `Inscripción ${({ approved: "aprobada", pending: "pendiente", cancelled: "cancelada" } as const)[e.st]} · ${e.f}` });
  ev.push({ icono: "book-open", texto: `Completó ${p?.done.length ?? 0} de ${lessonsOf(r)} lecciones` });
  for (const a of attemptsOf(u, s))
    ev.push({
      icono: "list-checks",
      texto: a.estado === "en_curso" ? `Examen final · intento ${a.n} · en curso` : `Examen final · intento ${a.n} · ${a.nota.toFixed(1)} · ${a.ok ? "aprobado" : "no aprobado"}`,
    });
  const cert = certificateFor(u, s);
  if (cert) ev.push({ icono: "award", texto: `Certificado emitido · folio ${cert.folio}` });
  if (p) ev.push({ icono: "clock", texto: `Último acceso: ${p.ultimoAcceso}` });
  return ev;
};

/* ---------- Alumnos ---------- */

export interface StudentFilter {
  curso?: string;
  rango?: DateRange;
  orden?: StudentOrder;
  q?: string;
}

const stripTitle = (n: string) => n.replace(/^(MVZ|Dra?\.)\s/, "");

export const listStudents = async (f: StudentFilter): Promise<StudentRow[]> => {
  const s = db();
  const hoy = hoyIso();
  const cursosPorAlumno = new Map<string, number>();
  const enCurso = f.curso ? new Set<string>() : null;
  for (const e of s.inscripciones) {
    if (!hasActiveCourseAccess(e.st, courseCloseDate(e.s), e.venceEl, hoy)) continue;
    cursosPorAlumno.set(e.u, (cursosPorAlumno.get(e.u) ?? 0) + 1);
    if (enCurso && e.s === f.curso) enCurso.add(e.u);
  }
  const rows = (await listaAlumnos(f.q ?? ""))
    .filter((a) => (!enCurso || enCurso.has(a.u)) && coincide(a, f.q ?? "") && inRange(a.registro, f.rango ?? ""))
    .map(({ u, ...a }) => ({ ...a, cursos: cursosPorAlumno.get(u) ?? 0 }));
  const o = f.orden ?? "recientes";
  return rows.sort((a, b) =>
    o === "nombre" ? stripTitle(a.nombre).localeCompare(stripTitle(b.nombre), "es") : o === "cursos" ? b.cursos - a.cursos : mxToIso(b.registro).localeCompare(mxToIso(a.registro)),
  );
};

/* Detalle de un alumno (por correo): distingue cursos con acceso vigente de cursos históricos (vencidos o desactivados),
   conservando siempre el avance, calificación, intentos y constancia emitida (K-14). */
export const studentDetail = async (correo: string): Promise<StudentDetail> => {
  const s = db();
  const hoy = hoyIso();
  const nowMs = now().getTime();
  const [a] = await personasPorCorreo([correo]);
  if (!a) throw notFound("Alumno no encontrado");
  const cursos = s.inscripciones
    .filter((e) => e.u === a.u && findCourse(e.s))
    .map((e): StudentCourse => {
      const r = findCourse(e.s)!;
      const venceEl = effectiveExpiryDate(r.course.fechaBaja, e.venceEl);
      const accesoActivo = hasActiveCourseAccess(e.st, r.course.fechaBaja, e.venceEl, hoy);
      const motivoInactivo: InactiveAccessReason | null = accesoActivo ? null : e.st === "pending" ? "pendiente" : e.st === "cancelled" ? "cancelado" : "vencido";
      const atts = attemptsOf(a.u, e.s);
      const p = s.avance.find((x) => x.u === a.u && x.s === e.s);
      let avance: number | null = null;
      let nota: number | null = null;
      let estado: GradebookState | null = null;
      let intentosMax: number | null = null;
      let ultimoAcceso: string | null = null;
      if (e.st !== "pending" && (p || atts.length)) {
        const ex = examOf(r);
        const max = maxFor(r, a.u);
        const { calculo, aprobatoria } = ex.config;
        const notas = atts.filter((x) => x.estado !== "en_curso").map((x) => x.nota);
        const passed = isPassedRef(r, a.u);
        const stuck = atts.length >= max || !canStillPass(notas, calculo, aprobatoria, attemptsLeft(max, atts.length));
        const ult = p?.ultimoAcceso ?? atts.at(-1)?.f ?? "";
        avance = progressPct(Math.min(p?.done.length ?? 0, lessonsOf(r)) + (passed ? 1 : 0), r.course);
        nota = passed ? finalNoteOf(r, a.u) : null;
        intentosMax = max === Infinity ? null : max;
        ultimoAcceso = ult || null;
        estado = passed ? "Aprobado" : ult && daysSince(ult, nowMs) > INACTIVE_DAYS ? "Inactivo" : stuck ? "Sin intentos" : "En curso";
      }
      return {
        inscripcionId: e.id,
        s: e.s,
        titulo: courseTitle(e.s),
        inscripcion: e.st,
        accesoActivo,
        venceEl,
        motivoInactivo,
        inscrito: e.f,
        avance,
        nota,
        estado,
        intentosMax,
        ultimoAcceso,
        folio: certificateFor(a.u, e.s)?.folio ?? null,
        intentos: atts.map((x) => ({ id: x.id, n: x.n, f: x.f, nota: x.nota, ok: x.ok, enCurso: x.estado === "en_curso" })),
      };
    });
  return { nombre: a.nombre, correo: a.correo, registro: a.registro, cursos };
};

/* ---------- Banco de preguntas ---------- */

export const listBank = async (): Promise<BankQuestion[]> => db().banco;

export const addBankQuestion = async (b: BankQuestionCreateRequest): Promise<BankQuestion> => {
  const q: BankQuestion = { id: nextId(db().banco), texto: b.texto, tipo: b.tipo, tema: b.tema, usos: 0 };
  db().banco.unshift(q);
  return q;
};

/* ---------- Automatizaciones ---------- */

export const listAutomations = async (): Promise<Automation[]> => db().automatizaciones;

export const updateAutomation = async (id: number, patch: AutomationUpdateRequest): Promise<Automation> => {
  const a = db().automatizaciones.find((x) => x.id === id);
  if (!a) throw notFound("Automatización no encontrada");
  Object.assign(a, patch);
  return a;
};

const daysBetweenIso = (fromIso: string, toIso: string): number => {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
};

/* Seguimiento de usuarios asignados por listado automático y su estado de activación (K-12). */
export const listActivations = async (): Promise<ActivationRecord[]> => {
  const s = db();
  const asignadas = s.inscripciones.filter((e) => Boolean(e.asignadoEn));
  if (!asignadas.length) return [];
  const conNombres = await conPersona(asignadas);
  return conNombres
    .map((e): ActivationRecord => {
      const p = s.avance.find((x) => x.u === e.u && x.s === e.s);
      const hasActivity = Boolean(p && (p.done.length > 0 || Object.keys(p.visto).length > 0)) || s.intentos.some((a) => a.u === e.u && a.s === e.s);
      const activadoEn = e.activadoEn ?? (hasActivity ? (mxToIso(p?.ultimoAcceso ?? "") || e.asignadoEn!) : null);
      return {
        inscripcionId: e.id,
        u: e.u,
        nombre: e.nombre,
        correo: e.correo,
        s: e.s,
        titulo: courseTitle(e.s),
        asignadoEn: e.asignadoEn!,
        bienvenidaEnviadaEn: e.bienvenidaEnviadaEn ?? null,
        recordatorioEnviadoEn: e.recordatorioEnviadoEn ?? null,
        activadoEn,
      };
    })
    .sort((a, b) => b.asignadoEn.localeCompare(a.asignadoEn) || b.inscripcionId - a.inscripcionId);
};

export const runActivationReminders = async (opts: { dias?: number; email?: EmailProvider; webUrl?: string } = {}): Promise<ActivationReminderResult> => {
  const s = db();
  const auto = s.automatizaciones.find((a) => a.id === 7);
  if (auto && (!auto.activa || !auto.correo)) throw conflict("Activa primero el Recordatorio de activación de cuenta y el canal de Correo");
  const dias = opts.dias ?? auto?.dias ?? 5;
  const emailProvider = opts.email ?? defaultEmailProvider;
  const webUrl = opts.webUrl || "https://kironmexico.com";
  const hoy = hoyIso();

  const elegibles = s.inscripciones.filter((e) => e.st === "approved" && Boolean(e.asignadoEn));
  const conNombres = await conPersona(elegibles);

  let enviados = 0;
  let yaNotificados = 0;
  let yaActivos = 0;
  const detalle: ActivationReminderResult["detalle"] = [];

  for (const row of conNombres) {
    const enr = s.inscripciones.find((x) => x.id === row.id);
    if (!enr || !enr.asignadoEn) continue;
    const p = s.avance.find((x) => x.u === enr.u && x.s === enr.s);
    const active = Boolean(enr.activadoEn) || Boolean(p && (p.done.length > 0 || Object.keys(p.visto).length > 0)) || s.intentos.some((a) => a.u === enr.u && a.s === enr.s);
    if (active) {
      if (!enr.activadoEn) enr.activadoEn = hoy;
      yaActivos++;
      continue;
    }
    if (enr.recordatorioEnviadoEn) {
      yaNotificados++;
      continue;
    }
    if (daysBetweenIso(enr.asignadoEn, hoy) < dias) continue;
    if (!row.correo || !row.correo.includes("@")) continue;

    const titulo = courseTitle(enr.s);
    const res = await emailProvider.send(correoRecordatorioActivacion({ correo: row.correo, nombre: row.nombre, curso: titulo, dias, webUrl }));
    if (res.enviado) {
      enr.recordatorioEnviadoEn = hoy;
      enviados++;
    }
    detalle.push({ correo: row.correo, nombre: row.nombre, curso: titulo, enviado: res.enviado });
  }

  return {
    dias,
    revisados: elegibles.length,
    enviados,
    yaNotificados,
    yaActivos,
    proveedorCorreo: emailProvider.nombre,
    detalle,
  };
};

/* ---------- Reportes (K-42 filtros por fecha, K-43 reporte por instructor) ---------- */

export interface ReportDateFilter {
  desde?: string;
  hasta?: string;
  mes?: string;
}

interface ResolvedDateRange {
  desde: string | null;
  hasta: string | null;
}

const lastDayOfMonth = (ym: string): string => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return `${ym}-${String(d).padStart(2, "0")}`;
};

const resolveDateFilter = (f?: ReportDateFilter): ResolvedDateRange => {
  const mes = f?.mes?.trim() || "";
  if (mes) return { desde: `${mes}-01`, hasta: lastDayOfMonth(mes) };
  const desde = f?.desde?.trim() || null;
  const hasta = f?.hasta?.trim() || null;
  if (desde && hasta && desde > hasta) throw badRequest("La fecha inicial no puede ser posterior a la final");
  return { desde, hasta };
};

const inDateRangeMx = (mxDate: string, r: ResolvedDateRange): boolean => {
  if (!r.desde && !r.hasta) return true;
  const iso = mxToIso(mxDate);
  if (!iso) return false;
  if (r.desde && iso < r.desde) return false;
  if (r.hasta && iso > r.hasta) return false;
  return true;
};

const aggregateInstructors = (
  courses: ReturnType<typeof allCourses>,
  inscripciones: ReturnType<typeof db>["inscripciones"],
  rows: Omit<GradebookRow, "nombre" | "correo">[],
  constancias: ReturnType<typeof db>["constancias"],
): InstructorReportRow[] => {
  const groups = new Map<
    string,
    { instructor: string; cursos: number; inscritas: number; terminaron: number; sumaNotas: number; conNota: number; constancias: number }
  >();
  for (const r of courses) {
    const slug = r.course.slug;
    const raw = (r.editor?.instructor ?? "").trim();
    const label = raw || "Sin instructor asignado";
    const key = normalize(label);
    const ins = inscripciones.filter((e) => e.s === slug && e.st === "approved").length;
    const cRows = rows.filter((x) => x.s === slug);
    const fin = cRows.filter((x) => x.estado === "Aprobado" && x.avance >= 100).length;
    const graded = cRows.filter((x) => x.nota !== null);
    const certs = constancias.filter((c) => c.ref === slug).length;
    if (!ins && !cRows.length && !certs) continue;
    const cur = groups.get(key) ?? { instructor: label, cursos: 0, inscritas: 0, terminaron: 0, sumaNotas: 0, conNota: 0, constancias: 0 };
    cur.cursos += 1;
    cur.inscritas += ins;
    cur.terminaron += fin;
    cur.sumaNotas += graded.reduce((acc, x) => acc + x.nota!, 0);
    cur.conNota += graded.length;
    cur.constancias += certs;
    groups.set(key, cur);
  }
  return [...groups.values()]
    .map((x) => ({
      instructor: x.instructor,
      cursos: x.cursos,
      inscritas: x.inscritas,
      terminaron: x.terminaron,
      tasa: x.inscritas ? Math.round((x.terminaron / x.inscritas) * 100) : 0,
      promedio: x.conNota ? Math.round((x.sumaNotas / x.conNota) * 10) / 10 : null,
      constancias: x.constancias,
    }))
    .sort((a, b) => b.inscritas - a.inscritas || a.instructor.localeCompare(b.instructor, "es"));
};

export const report = async (filtro?: ReportDateFilter): Promise<AcademyReport> => {
  const s = db();
  const r = resolveDateFilter(filtro);
  const filtered = Boolean(r.desde || r.hasta);
  const inscripciones = filtered ? s.inscripciones.filter((e) => inDateRangeMx(e.f, r)) : s.inscripciones;
  const allowedKeys = filtered ? new Set(inscripciones.filter((e) => e.st === "approved").map((e) => `${e.u}|${e.s}`)) : null;
  const g = allowedKeys ? gradebook().filter((row) => allowedKeys.has(`${row.u}|${row.s}`)) : gradebook();
  const constancias = filtered ? s.constancias.filter((c) => inDateRangeMx(c.fecha, r)) : s.constancias;
  const intentos = filtered ? s.intentos.filter((a) => inDateRangeMx(a.f, r)) : s.intentos;
  const year = (r.hasta ?? r.desde)?.slice(0, 4) ?? String(now().getFullYear());
  const courses = allCourses();
  const porCurso = courses
    .map((c) => {
      const slug = c.course.slug;
      const inscritas = inscripciones.filter((e) => e.s === slug && e.st === "approved").length;
      const rows = g.filter((x) => x.s === slug);
      const fin = rows.filter((x) => x.estado === "Aprobado" && x.avance >= 100);
      const graded = rows.filter((x) => x.nota !== null);
      return {
        slug,
        titulo: c.course.title,
        inscritas,
        terminaron: fin.length,
        tasa: inscritas ? Math.round((fin.length / inscritas) * 100) : 0,
        promedio: graded.length ? Math.round((graded.reduce((t, x) => t + x.nota!, 0) / graded.length) * 10) / 10 : null,
        constancias: constancias.filter((x) => x.ref === slug).length,
      };
    })
    .filter((x) => x.inscritas);
  const porInstructor = aggregateInstructors(courses, inscripciones, g, constancias);
  const tIns = porCurso.reduce((t, x) => t + x.inscritas, 0);
  const tFin = porCurso.reduce((t, x) => t + x.terminaron, 0);
  const grd = g.filter((x) => x.nota !== null);
  const inact = g.filter((x) => isInactive(x.ultimoAcceso)).length;
  const byQ = new Map<string, number[]>();
  for (const a of intentos) if (a.estado !== "en_curso") byQ.set(a.s, [...(byQ.get(a.s) ?? []), a.nota]);
  return {
    kpis: {
      tasaFinalizacion: tIns ? Math.round((tFin / tIns) * 100) : 0,
      calificacionPromedio: grd.length ? Math.round((grd.reduce((t, x) => t + x.nota!, 0) / grd.length) * 10) / 10 : null,
      activos: g.length - inact,
      inactivos: inact,
      constancias: constancias.length,
    },
    inscripcionesPorMes: Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map((mes) => ({
      mes,
      total: inscripciones.filter((e) => e.f.slice(3) === `${mes}/${year}`).length,
    })),
    promedioPorExamen: [...byQ].map(([slug, notas]) => ({
      slug,
      titulo: courseTitle(slug),
      intentos: notas.length,
      promedio: Math.round((notas.reduce((x, y) => x + y, 0) / notas.length) * 10) / 10,
    })),
    porCurso,
    porInstructor,
  };
};

/* Aprobados con su detalle y el resumen por curso. Los inscritos son los de aprobación vigente, como en Calificaciones. */
export const reporteAprobados = async (curso?: string): Promise<ReporteAprobados> => {
  if (curso) getCourse(curso);
  const rows = await listGradebook(curso);
  const ok = rows.filter((r) => r.estado === "Aprobado");
  const promedio = (l: GradebookRow[]) => (l.length ? Math.round((l.reduce((t, r) => t + (r.nota ?? 0), 0) / l.length) * 10) / 10 : null);
  const cursos = [...new Map(rows.map((r) => [r.s, r.titulo]))].sort((a, b) => a[1].localeCompare(b[1], "es"));
  return {
    generado: hoyMx(),
    curso: curso ? courseTitle(curso) : null,
    inscritos: rows.length,
    aprobados: ok.length,
    promedio: promedio(ok),
    porCurso: cursos.map(([slug, titulo]) => {
      const a = ok.filter((r) => r.s === slug);
      return { slug, titulo, inscritos: rows.filter((r) => r.s === slug).length, aprobados: a.length, promedio: promedio(a) };
    }),
    alumnos: ok
      .map((r) => {
        const cerrados = attemptsOf(r.u, r.s).filter((a) => a.estado !== "en_curso");
        return {
          nombre: r.nombre,
          correo: r.correo,
          curso: r.titulo,
          nota: r.nota ?? 0,
          /* La aprobatoria se configura en porcentaje; las calificaciones van de 0 a 10. */
          minima: examOf(getCourse(r.s)).config.aprobatoria / 10,
          intentos: r.intentosUsados,
          fecha: (cerrados.find((a) => a.ok) ?? cerrados.at(-1))?.f ?? null,
          folio: certificateFor(r.u, r.s)?.folio ?? null,
        };
      })
      .sort((a, b) => a.curso.localeCompare(b.curso, "es") || stripTitle(a.nombre).localeCompare(stripTitle(b.nombre), "es")),
  };
};

export const reportCsv = async (kind: ReportKind, filtro?: ReportDateFilter): Promise<string> => {
  const s = db();
  const range = resolveDateFilter(filtro);
  const filtered = Boolean(range.desde || range.hasta);
  const inscripciones = filtered ? s.inscripciones.filter((e) => inDateRangeMx(e.f, range)) : s.inscripciones;
  const allowedKeys = filtered ? new Set(inscripciones.filter((e) => e.st === "approved").map((e) => `${e.u}|${e.s}`)) : null;
  const rawBook = allowedKeys ? gradebook().filter((row) => allowedKeys.has(`${row.u}|${row.s}`)) : gradebook();
  const rows = await conPersona(rawBook);
  const constancias = filtered ? s.constancias.filter((c) => inDateRangeMx(c.fecha, range)) : s.constancias;
  let head: string[];
  let data: unknown[][];
  if (kind === "curso") {
    const per = allCourses().map((r) => {
      const x = rows.filter((y) => y.s === r.course.slug);
      const a = x.filter((y) => y.nota !== null);
      return { r, x, a, prom: a.length ? (a.reduce((t, y) => t + y.nota!, 0) / a.length).toFixed(1) : "" };
    });
    head = ["Curso", "Inscritos", "Aprobados", "Calificación promedio"];
    data = per.map((p) => [p.r.course.title, p.x.length, p.a.length, p.prom]);
  } else if (kind === "instructor") {
    const byInst = aggregateInstructors(allCourses(), inscripciones, rawBook, constancias);
    head = ["Instructor", "Cursos", "Inscritos", "Terminaron", "Tasa de finalización %", "Calificación promedio", "Certificados"];
    data = byInst.map((i) => [i.instructor, i.cursos, i.inscritas, i.terminaron, i.tasa, i.promedio !== null ? i.promedio.toFixed(1) : "", i.constancias]);
  } else if (kind === "avance") {
    head = ["Alumno", "Curso", "Avance %"];
    data = rows.map((r) => [r.nombre, r.titulo, r.avance]);
  } else if (kind === "inactividad") {
    head = ["Alumno", "Curso", "Último acceso", "Avance %"];
    data = rows.filter((r) => isInactive(r.ultimoAcceso)).map((r) => [r.nombre, r.titulo, r.ultimoAcceso, r.avance]);
  } else {
    head = ["Alumno", "Correo", "Curso", "Avance %", "Calificación", "Intentos", "Último acceso", "Estado"];
    data = rows.map((r) => [r.nombre, r.correo, r.titulo, r.avance, r.nota?.toFixed(1) ?? "", r.intentosUsados, r.ultimoAcceso, r.estado]);
  }
  return csvDocument([head, ...data]);
};
