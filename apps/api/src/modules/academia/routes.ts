import { Hono } from "hono";
import { z } from "zod";
import type { EmailProvider } from "../../lib/email";
import { v } from "../../lib/http";
import { DateRangeSchema, IdParam, optionalIsoDate, QuestionTypeSchema, required, slug, text } from "../../lib/schemas";
import { examConfigRows } from "../cursos/service";
import {
  addBankQuestion,
  getSettings,
  gradebookExcel,
  history,
  listActivations,
  listAutomations,
  listBank,
  listGradebook,
  listStudents,
  report,
  reportCsv,
  reporteAprobados,
  runActivationReminders,
  studentDetail,
  updateAutomation,
  updateSettings,
} from "./service";

const SettingsBody = z
  .object({
    enfoque: z.boolean(),
    resumen: z.boolean(),
    adminSinInsc: z.boolean(),
    login: z.boolean(),
    expira: z.boolean(),
    pct: z.number().int().min(1).max(100),
    ocultar: z.boolean(),
    marcarVisto: z.boolean(),
  })
  .partial();

const StudentsQuery = z.object({
  curso: slug.optional(),
  rango: DateRangeSchema.optional(),
  orden: z.enum(["recientes", "nombre", "cursos"]).optional(),
  q: text(120).optional(),
});

const MonthParam = z
  .string()
  .regex(/^(\d{4}-\d{2})?$/)
  .optional();

const ReportFilterQuery = z.object({
  desde: optionalIsoDate.optional(),
  hasta: optionalIsoDate.optional(),
  mes: MonthParam,
});

const GradebookExcelQuery = z.object({
  curso: slug.optional(),
  estado: z.enum(["", "Aprobado", "pendientes", "En curso", "Sin intentos", "Inactivo"]).optional(),
  q: text(120).optional(),
});

export interface AcademiaAdminDeps {
  email?: EmailProvider;
  webUrl?: string;
}

export const crearAcademiaAdmin = (deps: AcademiaAdminDeps = {}) =>
  new Hono()
    .get("/academia/ajustes", async (c) => c.json(await getSettings()))
    .patch("/academia/ajustes", v("json", SettingsBody), async (c) => c.json(await updateSettings(c.req.valid("json"))))
    .get("/academia/examenes", async (c) => c.json(await examConfigRows()))
    .get("/academia/calificaciones", v("query", z.object({ curso: slug.optional() })), async (c) => c.json(await listGradebook(c.req.valid("query").curso)))
    .get("/academia/calificaciones/excel", v("query", GradebookExcelQuery), async (c) => {
      const q = c.req.valid("query");
      const bytes = await gradebookExcel(q);
      const nombre = `calificaciones-${q.curso || "todos"}-kiron.xlsx`;
      return new Response(Buffer.from(bytes), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${nombre}"`,
        },
      });
    })
    .get("/academia/calificaciones/historial", v("query", z.object({ alumno: required(120), curso: slug })), async (c) => {
      const q = c.req.valid("query");
      return c.json(await history(q.alumno, q.curso));
    })
    .get("/academia/alumnos", v("query", StudentsQuery), async (c) => c.json(await listStudents(c.req.valid("query"))))
    .get("/academia/alumnos/detalle", v("query", z.object({ correo: z.email().max(160) })), async (c) => c.json(await studentDetail(c.req.valid("query").correo)))
    .get("/academia/banco", async (c) => c.json(await listBank()))
    .post("/academia/banco", v("json", z.object({ texto: required(600), tipo: QuestionTypeSchema, tema: required(80) })), async (c) => c.json(await addBankQuestion(c.req.valid("json")), 201))
    .get("/academia/automatizaciones", async (c) => c.json(await listAutomations()))
    .patch(
      "/academia/automatizaciones/:id",
      v("param", IdParam),
      v("json", z.object({ activa: z.boolean(), correo: z.boolean(), panel: z.boolean(), dias: z.number().int().min(1).max(30) }).partial()),
      async (c) => c.json(await updateAutomation(c.req.valid("param").id, c.req.valid("json"))),
    )
    .get("/academia/activaciones", async (c) => c.json(await listActivations()))
    .post(
      "/academia/recordatorios/ejecutar",
      v("json", z.object({ dias: z.number().int().min(1).max(30).optional() }).optional()),
      async (c) => c.json(await runActivationReminders({ dias: c.req.valid("json")?.dias, ...deps })),
    )
    .get("/academia/reportes", v("query", ReportFilterQuery), async (c) => c.json(await report(c.req.valid("query"))))
    .get("/academia/reportes/aprobados", v("query", z.object({ curso: slug.optional() })), async (c) => c.json(await reporteAprobados(c.req.valid("query").curso)))
    .get("/academia/reportes/:tipo", v("param", z.object({ tipo: z.enum(["alumno", "curso", "instructor", "avance", "inactividad"]) })), v("query", ReportFilterQuery), async (c) => {
      const tipo = c.req.valid("param").tipo;
      return c.body(await reportCsv(tipo, c.req.valid("query")), 200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="reporte-${tipo}-kiron.csv"`,
      });
    });

export const academiaAdmin = crearAcademiaAdmin();
