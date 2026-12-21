import { z } from "zod";
import { BANNER_MAX_BYTES, esEnlaceBanner, REF_BANNER } from "@kiron/shared";
import { imageDataUrl, required } from "../../lib/schemas";

const ref = z.string().regex(REF_BANNER, "Elige una imagen de la biblioteca");
const enlace = z
  .string()
  .trim()
  .max(500)
  .refine((s) => s === "" || esEnlaceBanner(s), "El enlace debe ser una ruta del sitio (/academia) o una dirección https://")
  .transform((s) => s || null)
  .nullable();
const pct = z.number().int().min(0).max(100);

export const EncuadreSchema = z.object({
  ajuste: z.enum(["completa", "rellenar"]),
  x: pct,
  y: pct,
  zoom: z.number().int().min(100).max(300),
  fondo: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .transform((s) => s.toLowerCase()),
});

export const BannerIdParam = z.object({ id: z.string().uuid() });

export const BannerGuardarBody = z.object({
  titulo: required(160),
  enlace: enlace.optional(),
  publicado: z.boolean().optional(),
  imagen: ref,
  imagenMovil: ref.nullable().optional(),
  encuadre: EncuadreSchema.optional(),
  encuadreMovil: EncuadreSchema.optional(),
  /* Caducidad (K-25): AAAA-MM-DD o null (no vence). Sin el campo, la API la calcula al crear. */
  vence: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")
    .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "Fecha inválida")
    .nullable()
    .optional(),
});
export const BannerEdicionBody = BannerGuardarBody.partial();

export const BannerOrdenBody = z.object({ ids: z.array(z.string().uuid()).min(1).max(50) });

const medida = z.number().int().min(100).max(8000);
export const BannerImagenAltaBody = z.object({
  nombre: required(160),
  imagen: imageDataUrl(["webp", "jpeg", "png"], BANNER_MAX_BYTES),
  ancho: medida,
  alto: medida,
});

export type BannerGuardarInput = z.infer<typeof BannerGuardarBody>;
export type BannerEdicionInput = z.infer<typeof BannerEdicionBody>;
export type BannerImagenAltaInput = z.infer<typeof BannerImagenAltaBody>;
