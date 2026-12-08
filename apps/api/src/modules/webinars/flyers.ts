/* Flyers de webinars en Supabase Storage (bucket público "webinars", 20261209000000_webinars.sql).
   - El flyer llega como data URL (JPG, PNG o WebP, hasta 2 MB). El tipo se decide por la firma del archivo (sus primeros
     bytes), no por lo que dice el data URL: un archivo que no es imagen se rechaza aunque diga image/png.
   - En la base solo se guarda la ruta (<marca>/<slug>-<aleatorio>.<ext>); la URL pública se arma al responder.
   - Pendiente (hallazgo abierto del dictamen): recodificar la imagen para quitar metadatos (p. ej. ubicación EXIF). */
import { randomBytes } from "node:crypto";
import { env } from "../../env";
import { registrarFallaAuth } from "../../lib/diagnostico";
import { badRequest, HttpError } from "../../lib/http";
import { getSupabaseAdmin } from "../../lib/supabase-admin";

export const BUCKET_FLYERS = "webinars";
export const FLYER_MAX_BYTES = 2 * 1024 * 1024;

export type TipoImagen = "jpg" | "png" | "webp";
const MIME: Record<TipoImagen, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/* Tipo real de la imagen por su firma, o null si no es JPG, PNG ni WebP. */
export const firmaImagen = (b: Uint8Array): TipoImagen | null => {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return "png";
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "webp";
  return null;
};

export interface FlyerListo {
  bytes: Uint8Array;
  tipo: TipoImagen;
  mime: string;
}

/* Data URL -> bytes validados. 400 si no es una imagen permitida o pesa más de 2 MB. */
export const leerFlyer = (dataUrl: string): FlyerListo => {
  const coma = dataUrl.indexOf(",");
  const bytes = new Uint8Array(Buffer.from(dataUrl.slice(coma + 1), "base64"));
  if (bytes.length > FLYER_MAX_BYTES) throw badRequest("El flyer pesa más de 2 MB");
  const tipo = firmaImagen(bytes);
  if (!tipo) throw badRequest("El flyer debe ser una imagen JPG, PNG o WebP");
  return { bytes, tipo, mime: MIME[tipo] };
};

export const rutaFlyer = (marca: string, slug: string, tipo: TipoImagen): string => `${marca}/${slug}-${randomBytes(4).toString("hex")}.${tipo}`;

/* Lo que la API usa de Storage. En pruebas se inyecta uno en memoria. */
export interface AlmacenFlyers {
  subir(ruta: string, f: FlyerListo): Promise<void>;
  /* De mejor esfuerzo: nunca lanza (un archivo huérfano no rompe nada). */
  borrar(ruta: string): Promise<void>;
  url(ruta: string): string;
}

const SIN_STORAGE = "No se pudo guardar el flyer. Intenta de nuevo en unos minutos.";

export const almacenSupabase = (): AlmacenFlyers | null => {
  const sb = getSupabaseAdmin();
  const base = env.SUPABASE_URL;
  if (!sb || !base) return null;
  return {
    async subir(ruta, f) {
      const { error } = await sb.storage.from(BUCKET_FLYERS).upload(ruta, f.bytes, { contentType: f.mime, upsert: false, cacheControl: "31536000" });
      if (error) {
        registrarFallaAuth("flyer no guardado en Storage", { status: Number((error as { statusCode?: string }).statusCode) || undefined });
        throw new HttpError(503, SIN_STORAGE);
      }
    },
    async borrar(ruta) {
      try {
        await sb.storage.from(BUCKET_FLYERS).remove([ruta]);
      } catch (e) {
        registrarFallaAuth("flyer no borrado de Storage", e);
      }
    },
    url: (ruta) => `${base.replace(/\/+$/, "")}/storage/v1/object/public/${BUCKET_FLYERS}/${ruta}`,
  };
};
