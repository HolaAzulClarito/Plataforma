/* Subida de imágenes para la descripción visual de cursos al bucket público "cursos" de Supabase Storage.
   Si Supabase Storage no está configurado (modo demo local o tests), devuelve el data URL validado para que el flujo siga funcionando. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { slugify } from "@kiron/shared";
import { env } from "../../env";
import { HttpError } from "../../lib/http";

export const COURSE_MEDIA_BUCKET = "cursos";
export const COURSE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const EXT_MAP: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp" };

let storageClient: SupabaseClient | null = null;
const getClient = (): SupabaseClient | null => {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  if (!storageClient) {
    storageClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  }
  return storageClient;
};

export async function uploadCourseDescImage(input: { filename: string; dataUrl: string }): Promise<{ url: string; path: string }> {
  const raw = input.dataUrl.trim();
  const m = DATA_URL_RE.exec(raw);
  if (!m) throw new HttpError(400, "La imagen debe ser JPG, PNG o WebP válida.");

  const mimeSubtype = m[1]!;
  const buf = Buffer.from(m[2]!, "base64");
  if (buf.byteLength > COURSE_IMAGE_MAX_BYTES) {
    throw new HttpError(400, "La imagen supera el límite de 5 MB.");
  }

  const client = getClient();
  if (!client) {
    return { url: raw, path: "" };
  }

  const baseName = slugify(input.filename.replace(/\.[^.]+$/, "")) || "curso";
  const ext = EXT_MAP[mimeSubtype] ?? "webp";
  const fullPath = `descripciones/editor/${baseName}-${Date.now().toString(36)}.${ext}`;

  const { error } = await client.storage.from(COURSE_MEDIA_BUCKET).upload(fullPath, buf, {
    contentType: `image/${mimeSubtype}`,
    cacheControl: "31536000",
    upsert: true,
  });
  if (error) throw new HttpError(503, "No se pudo subir la imagen a Supabase Storage.");

  const { data } = client.storage.from(COURSE_MEDIA_BUCKET).getPublicUrl(fullPath);
  return { url: data.publicUrl, path: fullPath };
}
