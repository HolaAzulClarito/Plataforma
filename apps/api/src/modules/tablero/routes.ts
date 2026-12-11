import { Hono } from "hono";
import { z } from "zod";
import { v } from "../../lib/http";
import type { OpcionesWebinars } from "../webinars/service";
import { dashboard, dashboardCsv } from "./service";

/* webinars: misma fuente que el módulo de webinars (Supabase con sesión real, memoria en el demo). */
export const tableroAdmin = (webinars: OpcionesWebinars) =>
  new Hono().get("/tablero", v("query", z.object({ formato: z.enum(["json", "csv"]).optional() })), async (c) => {
    if (c.req.valid("query").formato === "csv")
      return c.body(await dashboardCsv(webinars), 200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="tablero-kiron.csv"' });
    return c.json(await dashboard(webinars));
  });
