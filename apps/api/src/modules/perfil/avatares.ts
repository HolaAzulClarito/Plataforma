/* Fotos de perfil en Supabase Storage (bucket público "avatares", 20261231000000_perfil_telefono_foto.sql). Mismo
   criterio que banners y flyers: el tipo se decide por la firma del archivo y en la base solo va la ruta
   (<marca>/<cuenta>/foto-<aleatorio>.<ext>), sin nombre ni correo. */
import { randomBytes } from "node:crypto";
import { AUTH_MENSAJES, FOTO_PERFIL_MAX_BYTES } from "@kiron/shared";
import { env } from "../../env";
import { registrarFallaAuth } from "../../lib/diagnostico";
import { badRequest, HttpError } from "../../lib/http";
import { getSupabaseAdmin } from "../../lib/supabase-admin";
import { firmaImagen, type FlyerListo, type TipoImagen } from "../webinars/flyers";

export const BUCKET_AVATARES = "avatares";
const MIME: Record<TipoImagen, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/* Data URL -> bytes validados. 400 si no es WebP, JPG ni PNG o pesa más de 1 MB. */
export const leerFotoPerfil = (dataUrl: string): FlyerListo => {
  const bytes = new Uint8Array(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
  if (!bytes.length || bytes.length > FOTO_PERFIL_MAX_BYTES) throw badRequest(AUTH_MENSAJES.fotoInvalida);
  const tipo = firmaImagen(bytes);
  if (!tipo) throw badRequest(AUTH_MENSAJES.fotoInvalida);
  return { bytes, tipo, mime: MIME[tipo] };
};

export const rutaFoto = (marca: string, cuentaId: string, tipo: TipoImagen): string =>
  `${marca}/${cuentaId}/foto-${randomBytes(6).toString("hex")}.${tipo}`;

/* Lo guardado en perfiles.foto es una ruta del bucket si no empieza con http(s): ni data:. */
export const esRutaDelBucket = (foto: string): boolean => !/^(https?:|data:)/i.test(foto);

export interface AlmacenAvatares {
  subir(ruta: string, f: FlyerListo): Promise<void>;
  /* De mejor esfuerzo: nunca lanza. */
  borrar(ruta: string): Promise<void>;
  url(ruta: string): string;
}

const SIN_STORAGE = "No se pudo guardar la foto. Intenta de nuevo en unos minutos.";

export const almacenAvataresSupabase = (): AlmacenAvatares | null => {
  const sb = getSupabaseAdmin();
  const base = env.SUPABASE_URL;
  if (!sb || !base) return null;
  return {
    async subir(ruta, f) {
      const { error } = await sb.storage.from(BUCKET_AVATARES).upload(ruta, f.bytes, { contentType: f.mime, upsert: false, cacheControl: "31536000" });
      if (error) {
        registrarFallaAuth("foto de perfil no guardada en Storage", { status: Number((error as { statusCode?: string }).statusCode) || undefined });
        throw new HttpError(503, SIN_STORAGE);
      }
    },
    async borrar(ruta) {
      try {
        await sb.storage.from(BUCKET_AVATARES).remove([ruta]);
      } catch (e) {
        registrarFallaAuth("foto de perfil no borrada de Storage", e);
      }
    },
    url: (ruta) => `${base.replace(/\/+$/, "")}/storage/v1/object/public/${BUCKET_AVATARES}/${ruta}`,
  };
};

/* URL lista para <img>: las absolutas y los data URL tal cual; las rutas, con la URL pública del bucket. */
export const urlFoto = (foto: string | null, almacen: AlmacenAvatares | null): string | null => {
  if (!foto) return null;
  if (!esRutaDelBucket(foto)) return foto;
  return almacen ? almacen.url(foto) : null;
};

/* Campo foto de SesionInfo: la base guarda la ruta dentro del bucket y el navegador necesita la URL pública. Sin foto
   (o sin Storage para resolver la ruta) el campo no viaja y la web muestra las iniciales. */
export const fotoDeSesion = (foto: string | null | undefined, almacen: AlmacenAvatares | null = almacenAvataresSupabase()): { foto?: string } => {
  const url = urlFoto(foto ?? null, almacen);
  return url ? { foto: url } : {};
};
