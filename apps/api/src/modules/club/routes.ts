import { Hono } from "hono";
import { z } from "zod";
import { RULE_IDS } from "@kiron/shared";
import { usuarioActual } from "../../lib/usuario";
import { v } from "../../lib/http";
import { required, text } from "../../lib/schemas";
import { addReward, deleteReward, listRewards, listRules, myPoints, redeem, updateReward, updateRule } from "./service";

const RewardId = z.string().min(1).max(80).regex(/^[a-z0-9-]+$/);
const RewardIcon = z.enum(["gift", "graduation-cap", "award", "video", "package", "book-open", "tag"]);
const IsoDateOpt = z
  .string()
  .trim()
  .refine((s) => s === "" || /^\d{4}-\d{2}-\d{2}$/.test(s), "Fecha inválida (usa AAAA-MM-DD)");
const ImageOpt = z
  .string()
  .max(3_000_000)
  .refine((s) => /^data:image\/(jpeg|png|webp);base64,/.test(s) || /^https?:\/\//.test(s), "Imagen inválida")
  .nullable();
const CourseSlugOpt = z
  .string()
  .trim()
  .max(120)
  .refine((s) => s === "" || /^[a-z0-9-]+$/.test(s), "Slug de curso inválido");
const LinkOpt = z
  .string()
  .trim()
  .max(400)
  .refine((s) => s === "" || /^https?:\/\//i.test(s) || (s.startsWith("/") && !s.startsWith("//") && !s.includes("\\")), "Enlace inválido (usa https:// o una ruta /...)");

const RewardCreateBody = z.object({
  nombre: required(120),
  puntos: z.number().int().min(1).max(1_000_000),
  descripcion: text(240).optional(),
  icono: RewardIcon.optional(),
  imagen: ImageOpt.optional(),
  venceEl: IsoDateOpt.optional(),
  activo: z.boolean().optional(),
  cursoSlug: CourseSlugOpt.optional(),
  enlace: LinkOpt.optional(),
});

const RewardUpdateBody = z.object({
  nombre: required(120).optional(),
  puntos: z.number().int().min(1).max(1_000_000).optional(),
  descripcion: text(240).optional(),
  icono: RewardIcon.optional(),
  imagen: ImageOpt.optional(),
  venceEl: IsoDateOpt.optional(),
  activo: z.boolean().optional(),
  cursoSlug: CourseSlugOpt.optional(),
  enlace: LinkOpt.optional(),
});

export const clubPublic = new Hono()
  .get("/club/reglas", async (c) => c.json(await listRules()))
  .get("/club/premios", async (c) => c.json(await listRewards()));

export const clubMe = new Hono()
  .get("/puntos", async (c) => c.json(await myPoints(usuarioActual(c))))
  .post("/canjes", v("json", z.object({ premio: RewardId })), async (c) => c.json(await redeem(usuarioActual(c), c.req.valid("json").premio), 201));

export const clubAdmin = new Hono()
  .put("/club/reglas/:id", v("param", z.object({ id: z.enum(RULE_IDS) })), v("json", z.object({ puntos: z.number().int().min(0).max(100_000) })), async (c) =>
    c.json(await updateRule(c.req.valid("param").id, c.req.valid("json").puntos)),
  )
  .post("/club/premios", v("json", RewardCreateBody), async (c) => c.json(await addReward(c.req.valid("json")), 201))
  .patch("/club/premios/:id", v("param", z.object({ id: RewardId })), v("json", RewardUpdateBody), async (c) =>
    c.json(await updateReward(c.req.valid("param").id, c.req.valid("json"))),
  )
  .delete("/club/premios/:id", v("param", z.object({ id: RewardId })), async (c) => {
    await deleteReward(c.req.valid("param").id);
    return c.body(null, 204);
  });
