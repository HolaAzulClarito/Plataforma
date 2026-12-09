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

/* ── Fichas técnicas (PDF, DOC, DOCX) en Supabase Storage ── */
export const TECH_SHEET_BUCKET = "fichas-tecnicas";
export const TECH_SHEET_MAX_BYTES = 15 * 1024 * 1024;
export type TechSheetLang = "es" | "en";

export interface TechSheetFile {
  name: string;
  url: string;
  path: string;
}

export interface TechSheetsResponse {
  configured: boolean;
  es: TechSheetFile | null;
  en: TechSheetFile | null;
}

const SHEET_MIME_EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};
const SHEET_DATA_URL_RE = /^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/;

let sheetBucketReady = false;

async function ensureTechSheetBucket(client: SupabaseClient): Promise<void> {
  if (sheetBucketReady) return;
  const { data: buckets, error } = await client.storage.listBuckets();
  if (error) throw new HttpError(503, "No se pudo consultar el almacenamiento de fichas técnicas.");
  if (!buckets.some((b) => b.name === TECH_SHEET_BUCKET)) {
    const { error: createErr } = await client.storage.createBucket(TECH_SHEET_BUCKET, {
      public: true,
      allowedMimeTypes: Object.keys(SHEET_MIME_EXT),
      fileSizeLimit: "15MB",
    });
    if (createErr && !createErr.message.toLowerCase().includes("already exists")) {
      throw new HttpError(503, "No se pudo crear el bucket de fichas técnicas.");
    }
  }
  sheetBucketReady = true;
}

export async function listTechSheets(slug: string): Promise<TechSheetsResponse> {
  const client = getStorageClient();
  if (!client) return { configured: false, es: null, en: null };
  await ensureTechSheetBucket(client);

  const safeSlug = slugify(slug);
  const { data, error } = await client.storage.from(TECH_SHEET_BUCKET).list(safeSlug, { limit: 20 });
  if (error) return { configured: true, es: null, en: null };

  let es: TechSheetFile | null = null;
  let en: TechSheetFile | null = null;
  for (const f of data ?? []) {
    if (!f.name || f.name.startsWith(".")) continue;
    const fullPath = `${safeSlug}/${f.name}`;
    const { data: pub } = client.storage.from(TECH_SHEET_BUCKET).getPublicUrl(fullPath);
    if (f.name.startsWith("es-")) es = { name: f.name.slice(3), url: pub.publicUrl, path: fullPath };
    else if (f.name.startsWith("en-")) en = { name: f.name.slice(3), url: pub.publicUrl, path: fullPath };
  }
  return { configured: true, es, en };
}

export async function uploadTechSheet(input: {
  slug: string;
  lang: TechSheetLang;
  filename: string;
  dataUrl: string;
}): Promise<TechSheetFile> {
  const client = getStorageClient();
  if (!client) throw new HttpError(503, "Supabase Storage no está configurado en el servidor.");
  await ensureTechSheetBucket(client);

  const m = SHEET_DATA_URL_RE.exec(input.dataUrl.trim());
  if (!m) throw new HttpError(400, "Archivo inválido. Sube un PDF, DOC o DOCX.");

  const mime = m[1]!.toLowerCase();
  const extFromName = input.filename.split(".").pop()?.toLowerCase() ?? "";
  const ext = SHEET_MIME_EXT[mime] ?? (["pdf", "doc", "docx"].includes(extFromName) ? extFromName : null);
  if (!ext) throw new HttpError(400, "Solo se permiten archivos PDF, DOC o DOCX.");

  const contentType =
    SHEET_MIME_EXT[mime]
      ? mime
      : ext === "pdf"
        ? "application/pdf"
        : ext === "doc"
          ? "application/msword"
          : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  const buf = Buffer.from(m[2]!, "base64");
  if (buf.byteLength > TECH_SHEET_MAX_BYTES) {
    throw new HttpError(400, "El archivo supera el límite de 15 MB.");
  }

  const safeSlug = slugify(input.slug) || "producto";
  const cleanBase = slugify(input.filename.replace(/\.[^.]+$/, "")) || "ficha-tecnica";
  const fileName = `${input.lang}-${cleanBase}.${ext}`;
  const fullPath = `${safeSlug}/${fileName}`;

  /* Limpia versión previa del mismo idioma para evitar duplicados. */
  const { data: existing } = await client.storage.from(TECH_SHEET_BUCKET).list(safeSlug, { limit: 20 });
  const toRemove = (existing ?? []).filter((f) => f.name.startsWith(`${input.lang}-`)).map((f) => `${safeSlug}/${f.name}`);
  if (toRemove.length) await client.storage.from(TECH_SHEET_BUCKET).remove(toRemove);

  const { error } = await client.storage.from(TECH_SHEET_BUCKET).upload(fullPath, buf, {
    contentType,
    cacheControl: "3600",
    upsert: true,
  });
  if (error) throw new HttpError(503, "No se pudo subir la ficha técnica a Supabase Storage.");

  const { data } = client.storage.from(TECH_SHEET_BUCKET).getPublicUrl(fullPath);
  return { name: `${cleanBase}.${ext}`, url: data.publicUrl, path: fullPath };
}

export async function deleteTechSheet(slug: string, lang: TechSheetLang): Promise<void> {
  const client = getStorageClient();
  if (!client) throw new HttpError(503, "Supabase Storage no está configurado en el servidor.");
  await ensureTechSheetBucket(client);

  const safeSlug = slugify(slug);
  const { data: existing } = await client.storage.from(TECH_SHEET_BUCKET).list(safeSlug, { limit: 20 });
  const toRemove = (existing ?? []).filter((f) => f.name.startsWith(`${lang}-`)).map((f) => `${safeSlug}/${f.name}`);
  if (toRemove.length) await client.storage.from(TECH_SHEET_BUCKET).remove(toRemove);
}
