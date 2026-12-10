/* Imágenes de los diseños de constancia en Supabase Storage (bucket público "constancias", 20261223000000).
   - La imagen llega como data URL (JPG, PNG o WebP, hasta 1 MB, el límite del bucket). El tipo se decide por la firma del
     archivo, no por lo que dice el data URL (igual que los flyers de webinars).
   - Solo diseños, sin datos personales: el nombre del titular se dibuja al abrir la constancia. */
import { randomBytes } from "node:crypto";
import { DISENO_MAX_BYTES } from "@kiron/shared";
import { registrarFallaAuth } from "../../lib/diagnostico";
import { badRequest, HttpError } from "../../lib/http";
import { getSupabaseAdmin } from "../../lib/supabase-admin";
import { firmaImagen, type FlyerListo } from "../webinars/flyers";

export const BUCKET_DISENOS = "constancias";

export type ImagenDiseno = FlyerListo;

const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

/* Data URL -> bytes validados. 400 si no es una imagen permitida o pesa más de 1 MB. */
export const leerDiseno = (dataUrl: string): ImagenDiseno => {
  const coma = dataUrl.indexOf(",");
  const bytes = new Uint8Array(Buffer.from(dataUrl.slice(coma + 1), "base64"));
  if (bytes.length > DISENO_MAX_BYTES) throw badRequest("La imagen pesa más de 1 MB");
  const tipo = firmaImagen(bytes);
  if (!tipo) throw badRequest("El diseño debe ser una imagen JPG, PNG o WebP");
  return { bytes, tipo, mime: MIME[tipo] };
};

/* Clave nueva (cumple ^[a-z0-9_]{1,60}$) y ruta en el bucket (<marca>/<clave>.<ext>). */
export const claveNueva = (): string => `diseno_${randomBytes(5).toString("hex")}`;
export const rutaDiseno = (marca: string, clave: string, tipo: ImagenDiseno["tipo"]): string => `${marca}/${clave}.${tipo}`;

/* Lo que la API usa de Storage. En pruebas se inyecta uno en memoria. */
export interface AlmacenDisenos {
  subir(ruta: string, f: ImagenDiseno): Promise<void>;
  /* De mejor esfuerzo: nunca lanza (un archivo huérfano no rompe nada). */
  borrar(ruta: string): Promise<void>;
}

const SIN_STORAGE = "No se pudo guardar el diseño. Intenta de nuevo en unos minutos.";

export const almacenDisenosSupabase = (): AlmacenDisenos | null => {
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  return {
    async subir(ruta, f) {
      const { error } = await sb.storage.from(BUCKET_DISENOS).upload(ruta, f.bytes, { contentType: f.mime, upsert: false, cacheControl: "86400" });
      if (error) {
        registrarFallaAuth("diseño de constancia no guardado en Storage", { status: Number((error as { statusCode?: string }).statusCode) || undefined });
        throw new HttpError(503, SIN_STORAGE);
      }
    },
    async borrar(ruta) {
      try {
        await sb.storage.from(BUCKET_DISENOS).remove([ruta]);
      } catch (e) {
        registrarFallaAuth("diseño de constancia no borrado de Storage", e);
      }
    },
  };
};

export const SIN_ALMACEN = SIN_STORAGE;
