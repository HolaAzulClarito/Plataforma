/* Biblioteca de medios en Supabase Storage (bucket público "productos").
   Si SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY no están configuradas (modo demo sin Storage o tests),
   listMedia devuelve { configured: false, items: [] } sin fallar. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PRODUCT_IMAGE_MAX_BYTES, slugify } from "@kiron/shared";
import { env } from "../../env";
import { HttpError } from "../../lib/http";

export const MEDIA_BUCKET = "productos";
export const MEDIA_FOLDERS = ["kiron", "petspharma"] as const;
export type MediaFolder = (typeof MEDIA_FOLDERS)[number];

export interface MediaItem {
  name: string;
  folder: MediaFolder;
  path: string;
  url: string;
}

let storageClient: SupabaseClient | null = null;

const getStorageClient = (): SupabaseClient | null => {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  if (!storageClient) {
    storageClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });
  }
  return storageClient;
};

export async function listMedia(folder?: MediaFolder): Promise<{ configured: boolean; items: MediaItem[] }> {
  const client = getStorageClient();
  if (!client) return { configured: false, items: [] };

  const folders: readonly MediaFolder[] = folder ? [folder] : MEDIA_FOLDERS;
  const items: MediaItem[] = [];

  for (const dir of folders) {
    const { data, error } = await client.storage.from(MEDIA_BUCKET).list(dir, {
      limit: 500,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new HttpError(503, "No se pudo consultar la biblioteca de imágenes.");
    for (const f of data ?? []) {
      if (!f.name || f.name.startsWith(".")) continue;
      const fullPath = `${dir}/${f.name}`;
      const { data: pub } = client.storage.from(MEDIA_BUCKET).getPublicUrl(fullPath);
      items.push({ name: f.name, folder: dir, path: fullPath, url: pub.publicUrl });
    }
  }

  return { configured: true, items };
}

const DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const EXT_MAP: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp" };

export async function uploadMedia(input: { filename: string; dataUrl: string; folder?: MediaFolder }): Promise<{ url: string; path: string }> {
  const client = getStorageClient();
  if (!client) throw new HttpError(503, "Supabase Storage no está configurado en el servidor.");

  const m = DATA_URL_RE.exec(input.dataUrl.trim());
  if (!m) throw new HttpError(400, "La imagen debe ser JPG, PNG o WebP válida.");

  const mimeSubtype = m[1]!;
  const buf = Buffer.from(m[2]!, "base64");
  if (buf.byteLength > PRODUCT_IMAGE_MAX_BYTES) {
    throw new HttpError(400, "La imagen supera el límite de 1 MB.");
  }

  const folder: MediaFolder = input.folder && MEDIA_FOLDERS.includes(input.folder) ? input.folder : "kiron";
  const baseName = slugify(input.filename.replace(/\.[^.]+$/, "")) || "producto";
  const ext = EXT_MAP[mimeSubtype] ?? "webp";
  const uniqueName = `${baseName}-${Date.now().toString(36)}.${ext}`;
  const fullPath = `${folder}/${uniqueName}`;

  const { error } = await client.storage.from(MEDIA_BUCKET).upload(fullPath, buf, {
    contentType: `image/${mimeSubtype}`,
    cacheControl: "31536000",
    upsert: true,
  });
  if (error) throw new HttpError(503, "No se pudo subir la imagen a Supabase Storage.");

  const { data } = client.storage.from(MEDIA_BUCKET).getPublicUrl(fullPath);
  return { url: data.publicUrl, path: fullPath };
}
