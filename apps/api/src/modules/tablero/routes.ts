import { Hono } from "hono";
import { z } from "zod";
import { v } from "../../lib/http";
import { optionalIsoDate } from "../../lib/schemas";
import type { OpcionesWebinars } from "../webinars/service";
import { dashboard, dashboardCsv } from "./service";

const TableroQuery = z.object({
  formato: z.enum(["json", "csv"]).optional(),
  desde: optionalIsoDate.optional(),
  hasta: optionalIsoDate.optional(),
  mes: z
    .string()
    .regex(/^(\d{4}-\d{2})?$/)
    .optional(),
});

/* webinars: misma fuente que el módulo de webinars (Supabase con sesión real, memoria en el demo). */
export const tableroAdmin = (webinars: OpcionesWebinars) =>
  new Hono().get("/tablero", v("query", TableroQuery), async (c) => {
    const q = c.req.valid("query");
    const filtro = { desde: q.desde, hasta: q.hasta, mes: q.mes };
    if (q.formato === "csv")
      return c.body(await dashboardCsv(webinars, filtro), 200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="tablero-kiron.csv"' });
    return c.json(await dashboard(webinars, filtro));
  });
