/* Lectura de cursos reales desde Supabase (public.academia_cursos).
   Sin DATABASE_URL (hasDatabase() === false), cursos/service.ts usa el store en memoria (ADR-003). */
import { asc, eq } from "drizzle-orm";
import type { CourseTone, EditorCourse, EditorExam, EditorModule } from "@kiron/shared";
import { academiaCursos } from "../../db/schema";
import { hasDatabase, withDb } from "../../lib/db";

type Row = typeof academiaCursos.$inferSelect;

const toEditorCourse = (r: Row): EditorCourse => ({
  id: r.id,
  slug: r.slug,
  titulo: r.titulo,
  tituloEn: r.tituloEn,
  tipo: r.tipo,
  categoria: r.categoria,
  instructor: r.instructor,
  nivel: r.nivel,
  precioRegular: r.precioRegular,
  precio: r.precio,
  estado: r.estado,
  fecha: r.fecha,
  fechaProg: r.fechaProg,
  descripcion: r.descripcion,
  portada: r.portada,
  modulos: (Array.isArray(r.modulos) ? r.modulos : []) as EditorModule[],
  examen: r.examen as EditorExam,
  rating: r.rating,
  reviews: r.reviews,
  tone: r.tone as CourseTone,
});

let cache: EditorCourse[] | null = null;

export const getCachedDbCourses = (): EditorCourse[] | null => (hasDatabase() ? cache : null);

export const syncDbCourses = async (): Promise<void> => {
  if (!hasDatabase()) return;
  const rows = await withDb((d) =>
    d.select().from(academiaCursos).where(eq(academiaCursos.marca, "kiron")).orderBy(asc(academiaCursos.creadoEn)),
  );
  cache = rows.map(toEditorCourse);
};

export const clearDbCoursesCache = (): void => {
  cache = null;
};
