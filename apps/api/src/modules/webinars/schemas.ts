import { z } from "zod";
import { ESPECIES_WEBINAR, esGradoPonente, esLigaFacebook, esLigaZoom, youtubeId } from "@kiron/shared";
import { imageDataUrl, isoDate, required, slug, text } from "../../lib/schemas";

/* Alta y edición (PUT) usan el mismo cuerpo. En la edición, flyer omitido = se conserva; null = se quita. */
export const WebinarCreateBody = z
  .object({
    titulo: required(120),
    tituloEn: required(120),
    subtitulo: text(160).optional(),
    subtituloEn: text(160).optional(),
    descripcion: text(4000).optional(),
    descripcionEn: text(4000).optional(),
    /* Libre: mayúsculas, puntos y espacios sencillos (09/12/2026). */
    grado: z.string().trim().refine(esGradoPonente, { message: "El grado del ponente va en mayúsculas, con puntos (por ejemplo, MVZ o MV. MSC.)" }),
    ponente: required(120),
    fecha: isoDate,
    hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    duracion: z.union([z.literal(60), z.literal(90), z.literal(120)]),
    umbral: z.number().int().min(1).max(120),
    /* "proximo" está reservado (GET /api/webinars/proximo devuelve NextWebinar). */
    slug: slug.max(60).refine((x) => x !== "proximo", { message: 'La dirección "proximo" está reservada para el próximo webinar' }),
    modo: z.enum(["cloudflare", "youtube", "zoom", "facebook"]),
    youtube: text(300).optional(),
    zoom: text(500).optional(),
    facebook: text(500).optional(),
    grabacion: text(300).optional(),
    publicado: z.boolean(),
    flyer: imageDataUrl(["jpeg", "png", "webp"], 2 * 1024 * 1024).nullish(),
    /* "grabacion": webinar que ya pasó, dado de alta solo con su video. */
    tipo: z.enum(["evento", "grabacion"]).optional(),
    /* K-20: categoría o especialidad (texto libre) y especie. */
    categoria: text(60).optional(),
    especie: z.enum(ESPECIES_WEBINAR).nullish(),
  })
  .refine((w) => w.tipo === "grabacion" || w.modo !== "youtube" || !!youtubeId(w.youtube), { path: ["youtube"], message: "Enlace de YouTube no válido" })
  .refine((w) => w.tipo !== "grabacion" || !!youtubeId(w.grabacion), { path: ["grabacion"], message: "Pega el enlace de YouTube de la grabación" })
  .refine((w) => w.tipo === "grabacion" || w.modo !== "zoom" || esLigaZoom(w.zoom?.trim()), { path: ["zoom"], message: "Pega la liga de la reunión de Zoom" })
  /* La liga es opcional: sin ella se usa la página oficial de Kirón (FACEBOOK_KIRON). Si viene, tiene que ser de Facebook. */
  .refine((w) => w.tipo === "grabacion" || w.modo !== "facebook" || !w.facebook?.trim() || esLigaFacebook(w.facebook.trim()), {
    path: ["facebook"],
    message: "La liga de la transmisión tiene que ser de Facebook",
  })
  .refine((w) => !w.grabacion || !!youtubeId(w.grabacion), { path: ["grabacion"], message: "Enlace de YouTube de la grabación no válido" })
  .refine((w) => !w.subtitulo === !w.subtituloEn, { path: ["subtituloEn"], message: "El subtítulo va en español y en inglés, o en ninguno" });

export const PublicadoBody = z.object({ publicado: z.boolean() });

/* Avance de la grabación (registro tardío): tramos [inicio, fin) en segundos del video y la duración del video (1 min a
   6 h). Hasta 300 tramos por aviso. */
const segundo = z.number().finite().min(0).max(21600);
export const VistaBody = z.object({
  tramos: z
    .array(z.tuple([segundo, segundo]).refine(([a, b]) => b > a, { message: "Tramo vacío" }))
    .max(300),
  duracion: z.number().finite().min(60).max(21600),
});
