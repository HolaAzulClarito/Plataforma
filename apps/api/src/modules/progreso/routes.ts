import { Hono } from "hono";
import { z } from "zod";
import { usuarioActual } from "../../lib/usuario";
import { v } from "../../lib/http";
import { slug, SlugParam } from "../../lib/schemas";
import { getProgress, markLessonSeen, myCourses, reportLesson } from "./service";

const LessonParam = z.object({ slug, i: z.coerce.number().int().min(0).max(999) });

export const progresoMe = new Hono()
  .get("/cursos", async (c) => c.json(await myCourses(usuarioActual(c))))
  .get("/cursos/:slug/progreso", v("param", SlugParam), async (c) => c.json(await getProgress(usuarioActual(c), c.req.valid("param").slug)))
  .post("/cursos/:slug/lecciones/:i/avance", v("param", LessonParam), v("json", z.object({ pct: z.number().min(0).max(100) })), async (c) => {
    const p = c.req.valid("param");
    return c.json(await reportLesson(usuarioActual(c), p.slug, p.i, c.req.valid("json").pct));
  })
  /* Casilla "Visto" (ADR-010). */
  .post("/cursos/:slug/lecciones/:i/visto", v("param", LessonParam), async (c) => {
    const p = c.req.valid("param");
    return c.json(await markLessonSeen(usuarioActual(c), p.slug, p.i));
  });
