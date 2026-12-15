/* Lectura y escritura de cursos reales en Supabase (public.academia_cursos).
   Sin DATABASE_URL (hasDatabase() === false), cursos/service.ts y editor/service.ts usan el store en memoria (ADR-003). */
import { asc, eq } from "drizzle-orm";
import type { CourseTone, EditorCourse, EditorExam, EditorModule } from "@kiron/shared";
import { academiaCursos } from "../../db/schema";
import { hasDatabase, withDb } from "../../lib/db";
import { db as store } from "../../store";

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
/* creado_en (ISO) por id de curso; lo usa el listado público para ordenar del más nuevo al más viejo. */
const creados = new Map<string, string>();

export const dbCreadoEn = (id: string): string => creados.get(id) ?? "";

export const getCachedDbCourses = (): EditorCourse[] | null => (hasDatabase() ? cache : null);

export const syncDbCourses = async (): Promise<void> => {
  if (!hasDatabase()) return;
  const rows = await withDb((d) =>
    d.select().from(academiaCursos).where(eq(academiaCursos.marca, "kiron")).orderBy(asc(academiaCursos.creadoEn)),
  );
  cache = rows.map(toEditorCourse);
  creados.clear();
  for (const r of rows) creados.set(r.id, new Date(r.creadoEn).toISOString());
  /* Sincroniza db().editor para que el editor (GET/PATCH /api/admin/editor/cursos/:id) vea los cursos de Supabase. */
  store().editor = cache;
};

export const saveDbCourse = async (c: EditorCourse): Promise<void> => {
  if (!hasDatabase()) return;
  await withDb((d) =>
    d
      .insert(academiaCursos)
      .values({
        id: c.id,
        marca: "kiron",
        slug: c.slug,
        titulo: c.titulo,
        tituloEn: c.tituloEn,
        tipo: c.tipo,
        categoria: c.categoria,
        instructor: c.instructor,
        nivel: c.nivel,
        precioRegular: c.precioRegular,
        precio: c.precio,
        estado: c.estado,
        fecha: c.fecha,
        fechaProg: c.fechaProg,
        descripcion: c.descripcion,
        portada: c.portada,
        modulos: c.modulos,
        examen: c.examen,
        rating: c.rating ?? 0,
        reviews: c.reviews ?? 0,
        tone: c.tone ?? "a",
      })
      .onConflictDoUpdate({
        target: academiaCursos.id,
        set: {
          titulo: c.titulo,
          tituloEn: c.tituloEn,
          tipo: c.tipo,
          categoria: c.categoria,
          instructor: c.instructor,
          nivel: c.nivel,
          precioRegular: c.precioRegular,
          precio: c.precio,
          estado: c.estado,
          fecha: c.fecha,
          fechaProg: c.fechaProg,
          descripcion: c.descripcion,
          portada: c.portada,
          modulos: c.modulos,
          examen: c.examen,
          rating: c.rating ?? 0,
          reviews: c.reviews ?? 0,
          tone: c.tone ?? "a",
        },
      }),
  );
};

export const clearDbCoursesCache = (): void => {
  cache = null;
};
