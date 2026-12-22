import { Hono } from "hono";
import { z } from "zod";
import { usuarioActual } from "../../lib/usuario";
import { v } from "../../lib/http";
import { DateRangeSchema, EnrollmentStateSchema, IdParam, optionalIsoDate, slug, text } from "../../lib/schemas";
import { importEnrollments, type ImportEnrollDeps } from "./importar";
import { adminEnroll, adminEnrollments, bulkEnrollmentState, myEnrollments, requestEnrollment, setEnrollmentState } from "./service";

export const inscripcionesMe = new Hono()
  .get("/inscripciones", async (c) => c.json(await myEnrollments(usuarioActual(c))))
  .post("/inscripciones", v("json", z.object({ curso: slug })), async (c) => c.json(await requestEnrollment(usuarioActual(c), c.req.valid("json").curso), 201));

const AdminQuery = z.object({
  curso: slug.optional(),
  estado: EnrollmentStateSchema.optional(),
  q: text(120).optional(),
  rango: DateRangeSchema.optional(),
});

const ImportRowSchema = z.object({
  correo: text(160),
  nombre: text(120).optional(),
  cedula: text(20).optional(),
  siglas: text(20).optional(),
});

const ImportBody = z
  .object({
    curso: slug,
    venceEl: optionalIsoDate.optional(),
    archivo: z.object({ nombre: text(180).min(3), base64: z.string().min(4).max(6_500_000) }).optional(),
    filas: z.array(ImportRowSchema).min(1).max(3000).optional(),
    soloValidar: z.boolean().optional(),
  })
  .refine((b) => Boolean(b.archivo || b.filas?.length), { message: "Adjunta un archivo .xlsx/.csv o envía filas para importar" });

export const crearInscripcionesAdmin = (deps: ImportEnrollDeps = {}) =>
  new Hono()
    .get("/inscripciones", v("query", AdminQuery), async (c) => c.json(await adminEnrollments(c.req.valid("query"))))
    .post("/inscripciones", v("json", z.object({ curso: slug, correos: z.array(z.email().max(160)).min(1).max(500), venceEl: optionalIsoDate.optional() })), async (c) => {
      const b = c.req.valid("json");
      return c.json(await adminEnroll(b.curso, b.correos, b.venceEl), 201);
    })
    .post("/inscripciones/importar", v("json", ImportBody), async (c) => c.json(await importEnrollments(c.req.valid("json"), deps), 201))
    .post("/inscripciones/lote", v("json", z.object({ ids: z.array(z.number().int().min(1)).min(1).max(5000), estado: EnrollmentStateSchema })), async (c) => {
      const b = c.req.valid("json");
      return c.json(await bulkEnrollmentState(b.ids, b.estado));
    })
    .patch("/inscripciones/:id", v("param", IdParam), v("json", z.object({ estado: EnrollmentStateSchema, venceEl: optionalIsoDate.optional() })), async (c) => {
      const b = c.req.valid("json");
      return c.json(await setEnrollmentState(c.req.valid("param").id, b.estado, b.venceEl));
    });

export const inscripcionesAdmin = crearInscripcionesAdmin();
