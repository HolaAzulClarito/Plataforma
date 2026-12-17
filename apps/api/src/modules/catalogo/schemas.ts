/* Validación de la administración de productos (ADR-009). */
import { z } from "zod";
import { PRODUCT_IMAGE_MAX, PRODUCT_IMAGE_MAX_BYTES, PRODUCT_IMAGE_TYPES, PRODUCT_IMAGES_TOTAL_BYTES } from "@kiron/shared";
import { imageDataUrl, required, slug, text } from "../../lib/schemas";

/* Imagen: data URL JPG/PNG/WebP de hasta 1 MB o URL https. */
const image = z.union([imageDataUrl(PRODUCT_IMAGE_TYPES, PRODUCT_IMAGE_MAX_BYTES), z.string().trim().max(500).regex(/^https:\/\/[^\s"'<>]+$/)]);

const dataUrlBytes = (s: string) => (s.startsWith("data:") ? Math.floor(((s.length - s.indexOf(",") - 1) * 3) / 4) : 0);

const list = (max: number, item: z.ZodType<string>) => z.array(item).max(max);

const ProductFields = z
  .object({
    name: required(160),
    slug,
    /* Vacía = sin categoría (ADR-017). */
    cat: text(80),
    categories: list(10, required(80)).optional(),
    img: z.union([z.literal(""), image]),
    images: z.array(image).max(PRODUCT_IMAGE_MAX - 1).optional(),
    shortDesc: text(600).optional(),
    desc: text(20000).optional(),
    inventoryStatus: z.enum(["in_stock", "out_of_stock", "on_backorder"]),
    stock: z.number().int().min(0).max(1_000_000).nullish(),
    sku: text(64).regex(/^[A-Za-z0-9._\-/ ]*$/).optional(),
    status: z.enum(["published", "draft"]),
    publishedAt: z.union([z.literal(""), z.iso.datetime({ offset: true })]).optional(),
    isNew: z.boolean().optional(),
    featured: z.boolean().optional(),
    active: text(200).optional(),
    form: text(120).optional(),
    species: list(10, required(60)).optional(),
    pres: text(200).optional(),
    via: text(80).optional(),
    reg: text(60).optional(),
    indications: list(20, required(200)).optional(),
    related: list(12, slug).optional(),
  })
  .strict();

const imagesWithinLimit = (p: { img?: string; images?: string[] }) => [p.img ?? "", ...(p.images ?? [])].reduce((n, s) => n + dataUrlBytes(s), 0) <= PRODUCT_IMAGES_TOTAL_BYTES;
const imagesMsg = { path: ["images"], message: "Las imágenes pesan demasiado en conjunto" };

/* Alta: producto completo. */
export const ProductSaveBody = ProductFields.refine(imagesWithinLimit, imagesMsg);
/* Edición: solo los campos enviados (el editor manda todos; las acciones rápidas, solo el estado). */
export const ProductPatchBody = ProductFields.partial().refine(imagesWithinLimit, imagesMsg);

export type ProductSaveInput = z.infer<typeof ProductSaveBody>;
export type ProductPatchInput = z.infer<typeof ProductPatchBody>;

export const ProductListQuery = z.object({
  q: text(120).optional(),
  cat: text(80).optional(),
  status: z.enum(["", "published", "draft"]).optional(),
  inventory: z.enum(["", "in_stock", "out_of_stock", "on_backorder"]).optional(),
});

export type ProductListInput = z.infer<typeof ProductListQuery>;

/* Categorías (ADR-017). */
export const CategoryBody = z.object({ nombre: required(80).transform((s) => s.replace(/\s+/g, " ")) });
export const CategoryParam = z.object({ nombre: required(80) });

/* Representantes (/admin/representantes). Cada persona: [nombre, puesto, usuario del correo @kironmexico.com, teléfono a 10
   dígitos]. El puesto puede ir vacío, como en el sitio actual. Las zonas no se repiten (zona es única en la base). */
const RepPersonBody = z.tuple([
  required(120),
  text(80),
  z.string().trim().toLowerCase().min(1).max(64).regex(/^[a-z0-9._-]+$/),
  z
    .string()
    .trim()
    .max(20)
    .regex(/^[\d ()-]+$/)
    .refine((s) => s.replace(/\D/g, "").length === 10),
]);
export const RepsSaveBody = z.object({
  zonas: z
    .array(z.object({ zone: required(60), states: required(400), people: z.array(RepPersonBody).max(60) }))
    .max(30)
    .refine((zs) => new Set(zs.map((z) => z.zone.toLowerCase())).size === zs.length, { message: "Hay dos zonas con el mismo nombre." }),
  nacionales: z.array(RepPersonBody).max(20),
});

