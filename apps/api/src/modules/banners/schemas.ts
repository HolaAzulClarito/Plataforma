import { z } from "zod";
import { BANNER_MAX_BYTES, esEnlaceBanner } from "@kiron/shared";
import { imageDataUrl, required } from "../../lib/schemas";

const imagen = imageDataUrl(["webp", "jpeg", "png"], BANNER_MAX_BYTES);
const medida = z.number().int().min(100).max(6000);
const enlace = z
  .string()
  .trim()
  .max(500)
  .refine((s) => s === "" || esEnlaceBanner(s), "El enlace debe ser una ruta del sitio (/academia) o una dirección https://")
  .transform((s) => s || null)
  .nullable();

export const BannerIdParam = z.object({ id: z.string().uuid() });

export const BannerAltaBody = z.object({
  titulo: required(160),
  enlace: enlace.optional(),
  publicado: z.boolean().optional(),
  imagen,
  ancho: medida,
  alto: medida,
  imagenMovil: imagen.nullable().optional(),
});

export const BannerEdicionBody = z
  .object({
    titulo: required(160).optional(),
    enlace: enlace.optional(),
    publicado: z.boolean().optional(),
    imagen: imagen.optional(),
    ancho: medida.optional(),
    alto: medida.optional(),
    imagenMovil: imagen.nullable().optional(),
  })
  .refine((b) => (b.imagen === undefined ? b.ancho === undefined && b.alto === undefined : b.ancho !== undefined && b.alto !== undefined), {
    message: "Una imagen nueva lleva su ancho y alto",
  });

export const BannerOrdenBody = z.object({ ids: z.array(z.string().uuid()).min(1).max(50) });

export type BannerAltaInput = z.infer<typeof BannerAltaBody>;
export type BannerEdicionInput = z.infer<typeof BannerEdicionBody>;
