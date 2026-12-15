/* Imágenes de la biblioteca de banners en Supabase Storage (bucket público "banners", 20261230000000_banners.sql). Mismo
   criterio que los flyers: el tipo se decide por la firma del archivo y en la base solo va la ruta
   (<marca>/banner-<aleatorio>.<ext>). */
import { randomBytes } from "node:crypto";
import { BANNER_MAX_BYTES } from "@kiron/shared";
import { env } from "../../env";
import { registrarFallaAuth } from "../../lib/diagnostico";
import { badRequest, HttpError } from "../../lib/http";
import { getSupabaseAdmin } from "../../lib/supabase-admin";
import { firmaImagen, type FlyerListo, type TipoImagen } from "../webinars/flyers";

export const BUCKET_BANNERS = "banners";
const MIME: Record<TipoImagen, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/* Data URL -> bytes validados. 400 si no es WebP, JPG ni PNG o pesa más de 1.5 MB. */
export const leerImagenBanner = (dataUrl: string): FlyerListo => {
  const bytes = new Uint8Array(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
  if (bytes.length > BANNER_MAX_BYTES) throw badRequest("La imagen del banner pesa más de 1.5 MB");
  const tipo = firmaImagen(bytes);
  if (!tipo) throw badRequest("El banner debe ser una imagen WebP, JPG o PNG");
  return { bytes, tipo, mime: MIME[tipo] };
};

export const rutaBanner = (marca: string, tipo: TipoImagen): string => `${marca}/banner-${randomBytes(6).toString("hex")}.${tipo}`;

export interface AlmacenBanners {
  subir(ruta: string, f: FlyerListo): Promise<void>;
  /* De mejor esfuerzo: nunca lanza. */
  borrar(ruta: string): Promise<void>;
  url(ruta: string): string;
}

const SIN_STORAGE = "No se pudo guardar el banner. Intenta de nuevo en unos minutos.";

export const almacenBannersSupabase = (): AlmacenBanners | null => {
  const sb = getSupabaseAdmin();
  const base = env.SUPABASE_URL;
  if (!sb || !base) return null;
  return {
    async subir(ruta, f) {
      const { error } = await sb.storage.from(BUCKET_BANNERS).upload(ruta, f.bytes, { contentType: f.mime, upsert: false, cacheControl: "31536000" });
      if (error) {
        registrarFallaAuth("banner no guardado en Storage", { status: Number((error as { statusCode?: string }).statusCode) || undefined });
        throw new HttpError(503, SIN_STORAGE);
      }
    },
    async borrar(ruta) {
      try {
        await sb.storage.from(BUCKET_BANNERS).remove([ruta]);
      } catch (e) {
        registrarFallaAuth("banner no borrado de Storage", e);
      }
    },
    url: (ruta) => `${base.replace(/\/+$/, "")}/storage/v1/object/public/${BUCKET_BANNERS}/${ruta}`,
  };
};
