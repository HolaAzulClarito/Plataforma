/* Inscripciones: el único control de acceso a un curso. El precio nunca interviene. */
import {
  effectiveExpiryDate,
  hasActiveCourseAccess,
  inRange,
  isEnrollmentExpired,
  type AdminEnrollmentList,
  type DateRange,
  type Enrollment,
  type EnrollmentState,
} from "@kiron/shared";
import { db, nextId } from "../../store";
import { hoyIso, hoyMx } from "../../lib/clock";
import { conflict, notFound } from "../../lib/http";
import { courseCloseDate, courseTitle, findCourse, isVisible } from "../cursos/service";
import { coincide, conPersona, personasPorCorreo } from "../academia/personas";

export const enrollmentOf = (u: string, s: string): Enrollment | undefined => db().inscripciones.find((e) => e.u === u && e.s === s);

/* Acceso vigente al curso: inscripción aprobada y fecha de baja (global del curso o individual) aún no cumplida (K-13). */
export const hasApprovedEnrollment = (u: string, s: string): boolean => {
  const e = enrollmentOf(u, s);
  return hasActiveCourseAccess(e?.st, courseCloseDate(s), e?.venceEl, hoyIso());
};

/* Crea o actualiza la inscripción de un alumno en un curso (equivale a enrUpsert del demo). */
export const upsertEnrollment = (u: string, s: string, st: EnrollmentState, por: string, venceEl?: string): Enrollment => {
  const list = db().inscripciones;
  let e = enrollmentOf(u, s);
  if (!e) {
    e = { id: nextId(list), u, s, st, f: hoyMx(), por, ...(venceEl ? { venceEl } : {}) };
    list.unshift(e);
  } else {
    e.st = st;
    e.por = por;
    if (st !== "cancelled") e.f = hoyMx();
    if (venceEl !== undefined) {
      if (venceEl) e.venceEl = venceEl;
      else delete e.venceEl;
    }
  }
  if (st === "approved" && !db().avance.some((a) => a.u === u && a.s === s))
    db().avance.push({ u, s, done: [], visto: {}, ultimoAcceso: hoyMx() });
  return e;
};

export const myEnrollments = async (u: string): Promise<Enrollment[]> => db().inscripciones.filter((e) => e.u === u);

/* Todos los cursos y diplomados (incluidos los gratuitos) requieren solicitud pendiente que aprueba el administrador. */
export const requestEnrollment = async (u: string, slug: string): Promise<Enrollment> => {
  const r = findCourse(slug);
  if (!r || !isVisible(r)) throw notFound("Curso no encontrado");
  if (isEnrollmentExpired(r.course.fechaBaja, hoyIso())) throw conflict("Este curso ya cerró");
  const e = enrollmentOf(u, slug);
  if (e?.st === "approved" && hasActiveCourseAccess(e.st, r.course.fechaBaja, e.venceEl, hoyIso())) throw conflict("Ya estás inscrito en este curso");
  if (e?.st === "pending") throw conflict("Tu solicitud ya está en revisión");
  return upsertEnrollment(u, slug, "pending", "Solicitud del médico");
};

export interface EnrollmentFilter {
  curso?: string;
  estado?: EnrollmentState;
  q?: string;
  rango?: DateRange;
}

export const adminEnrollments = async (f: EnrollmentFilter): Promise<AdminEnrollmentList> => {
  const all = db().inscripciones;
  const hoy = hoyIso();
  const items = (await conPersona(all.filter((e) => (!f.curso || e.s === f.curso) && (!f.estado || e.st === f.estado) && inRange(e.f, f.rango ?? ""))))
    .filter((e) => coincide(e, f.q ?? ""))
    .map((e) => {
      const venceEfectiva = effectiveExpiryDate(courseCloseDate(e.s), e.venceEl);
      return { ...e, titulo: courseTitle(e.s), venceEfectiva, vencida: isEnrollmentExpired(venceEfectiva, hoy) };
    });
  const cnt = (k: EnrollmentState) => all.filter((e) => e.st === k).length;
  return { items, conteo: { approved: cnt("approved"), pending: cnt("pending"), cancelled: cnt("cancelled") } };
};

export const adminEnroll = async (slug: string, correos: string[], venceEl?: string): Promise<{ inscritas: Enrollment[] }> => {
  if (!findCourse(slug)) throw notFound("Curso no encontrado");
  const alumnos = await personasPorCorreo(correos);
  if (alumnos.length < new Set(correos.map((c) => c.trim().toLowerCase())).size) throw notFound("Alguno de los correos no corresponde a un alumno registrado");
  return { inscritas: alumnos.map((a) => upsertEnrollment(a.u, slug, "approved", "Equipo Kirón", venceEl)) };
};

export const setEnrollmentState = async (id: number, st: EnrollmentState, venceEl?: string): Promise<Enrollment> => {
  const e = db().inscripciones.find((x) => x.id === id);
  if (!e) throw notFound("Inscripción no encontrada");
  return upsertEnrollment(e.u, e.s, st, "Equipo Kirón", venceEl);
};

export const bulkEnrollmentState = async (ids: number[], st: EnrollmentState): Promise<{ actualizadas: number }> => {
  const set = new Set(ids);
  const rows = db().inscripciones.filter((e) => set.has(e.id) && e.st !== st);
  rows.forEach((e) => upsertEnrollment(e.u, e.s, st, "Equipo Kirón"));
  return { actualizadas: rows.length };
};
