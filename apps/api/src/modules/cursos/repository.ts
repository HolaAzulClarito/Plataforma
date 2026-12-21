/* Lectura y escritura de cursos reales en Supabase (public.academia_cursos).
   Sin DATABASE_URL (hasDatabase() === false), cursos/service.ts y editor/service.ts usan el store en memoria (ADR-003). */
import { and, asc, eq } from "drizzle-orm";
import type { CourseTone, EditorCourse, EditorExam, EditorModule } from "@kiron/shared";
import { academiaCursos } from "../../db/schema";
import { hasDatabase, withDb } from "../../lib/db";
import { db as store } from "../../store";

type Row = Omit<typeof academiaCursos.$inferSelect, "orden" | "fechaBaja"> & { orden?: number; fechaBaja?: string };

const isMissingCol = (err: unknown): boolean => {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "42703" || e?.cause?.code === "42703";
};

const baseColumns = {
  id: academiaCursos.id,
  marca: academiaCursos.marca,
  wpId: academiaCursos.wpId,
  slug: academiaCursos.slug,
  titulo: academiaCursos.titulo,
  tituloEn: academiaCursos.tituloEn,
  tipo: academiaCursos.tipo,
  categoria: academiaCursos.categoria,
  instructor: academiaCursos.instructor,
  nivel: academiaCursos.nivel,
  precioRegular: academiaCursos.precioRegular,
  precio: academiaCursos.precio,
  estado: academiaCursos.estado,
  fecha: academiaCursos.fecha,
  fechaProg: academiaCursos.fechaProg,
  descripcion: academiaCursos.descripcion,
  portada: academiaCursos.portada,
  modulos: academiaCursos.modulos,
  examen: academiaCursos.examen,
  rating: academiaCursos.rating,
  reviews: academiaCursos.reviews,
  tone: academiaCursos.tone,
  plantillaConstancia: academiaCursos.plantillaConstancia,
  plantillaConstanciaVertical: academiaCursos.plantillaConstanciaVertical,
  creadoEn: academiaCursos.creadoEn,
  actualizadoEn: academiaCursos.actualizadoEn,
};

let hasOrdenCol: boolean | null = null;
let memOrder: string[] | null = null;

const applyMemOrder = (list: EditorCourse[]): EditorCourse[] => {
  if (!memOrder) return list;
  const rank = new Map(memOrder.map((s, i) => [s, i]));
  return list
    .map((item, idx) => ({ item, idx, r: rank.get(item.slug) ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.r - b.r || a.idx - b.idx)
    .map((x) => x.item);
};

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
  fechaBaja: r.fechaBaja ?? "",
  descripcion: r.descripcion,
  portada: r.portada,
  modulos: (Array.isArray(r.modulos) ? r.modulos : []) as EditorModule[],
  examen: r.examen as EditorExam,
  rating: r.rating,
  reviews: r.reviews,
  tone: r.tone as CourseTone,
});

const COURSES_TTL_MS = 60_000;
let cache: EditorCourse[] | null = null;
let cacheAt = 0;
let syncInFlight: Promise<void> | null = null;
/* creado_en (ISO) por id de curso; lo usa el listado público para ordenar del más nuevo al más viejo. */
const creados = new Map<string, string>();

export const dbCreadoEn = (id: string): string => creados.get(id) ?? "";

export const getCachedDbCourses = (): EditorCourse[] | null => (hasDatabase() ? cache : null);

export const syncDbCourses = async (force = false): Promise<void> => {
  if (!hasDatabase()) return;
  if (!force && cache !== null && Date.now() - cacheAt < COURSES_TTL_MS) return;
  if (syncInFlight) return syncInFlight;
  syncInFlight = (async () => {
    const rows = await withDb(async (d) => {
      if (hasOrdenCol !== false) {
        try {
          const res = await d
            .select()
            .from(academiaCursos)
            .where(eq(academiaCursos.marca, "kiron"))
            .orderBy(asc(academiaCursos.orden), asc(academiaCursos.creadoEn));
          hasOrdenCol = true;
          return res as Row[];
        } catch (err) {
          if (!isMissingCol(err)) throw err;
          hasOrdenCol = false;
        }
      }
      return (await d.select(baseColumns).from(academiaCursos).where(eq(academiaCursos.marca, "kiron")).orderBy(asc(academiaCursos.creadoEn))) as Row[];
    });
    const mapped = rows.map(toEditorCourse);
    cache = hasOrdenCol === false ? applyMemOrder(mapped) : mapped;
    cacheAt = Date.now();
    creados.clear();
    for (const r of rows) creados.set(r.id, new Date(r.creadoEn).toISOString());
    /* Sincroniza db().editor para que el editor (GET/PATCH /api/admin/editor/cursos/:id) vea los cursos de Supabase. */
    store().editor = cache;
  })();
  try {
    await syncInFlight;
  } finally {
    syncInFlight = null;
  }
};

export const saveDbCourse = async (c: EditorCourse): Promise<void> => {
  if (!hasDatabase()) return;
  const baseValues = {
    id: c.id,
    marca: "kiron" as const,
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
  };
  const updateSet = {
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
  };
  await withDb(async (d) => {
    if (hasOrdenCol !== false) {
      try {
        await d
          .insert(academiaCursos)
          .values({ ...baseValues, fechaBaja: c.fechaBaja ?? "", orden: cache ? cache.length : 0 })
          .onConflictDoUpdate({ target: academiaCursos.id, set: { ...updateSet, fechaBaja: c.fechaBaja ?? "" } });
        hasOrdenCol = true;
        return;
      } catch (err) {
        if (!isMissingCol(err)) throw err;
        hasOrdenCol = false;
      }
    }
    await d.insert(academiaCursos).values(baseValues).onConflictDoUpdate({ target: academiaCursos.id, set: updateSet });
  });
  cacheAt = 0;
};

export const reorderDbCourses = async (slugs: string[]): Promise<void> => {
  memOrder = slugs;
  if (cache) {
    cache = applyMemOrder(cache);
    store().editor = cache;
  }
  if (!hasDatabase() || hasOrdenCol === false) return;
  const orderedSlugs = cache ? cache.map((c) => c.slug) : slugs;
  await withDb(async (d) => {
    try {
      for (let i = 0; i < orderedSlugs.length; i++) {
        const slug = orderedSlugs[i]!;
        await d
          .update(academiaCursos)
          .set({ orden: i })
          .where(and(eq(academiaCursos.marca, "kiron"), eq(academiaCursos.slug, slug)));
      }
      hasOrdenCol = true;
    } catch (err) {
      if (!isMissingCol(err)) throw err;
      hasOrdenCol = false;
    }
  });
};

export const clearDbCoursesCache = (): void => {
  cache = null;
  cacheAt = 0;
  hasOrdenCol = null;
  memOrder = null;
};
