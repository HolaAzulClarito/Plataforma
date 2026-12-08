/* Sube los WebP convertidos (webp-productos/kiron y webp-productos/petspharma) a Supabase Storage
   en el bucket público "productos" y actualiza public.productos (imagen + imagenes) para los productos de Kirón.
   Uso: node --env-file=apps/api/.env scripts/subir-imagenes-supabase.mjs */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const SUPABASE_URL = process.env.SUPABASE_URL || "https://ltosuaoejbmkqpcerjli.supabase.co";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DATABASE_URL = process.env.DATABASE_URL;
const BUCKET = "productos";

if (!SERVICE_KEY) {
  console.error("Falta SUPABASE_SERVICE_ROLE_KEY en apps/api/.env (Supabase -> Project Settings -> API -> service_role).");
  process.exit(1);
}
if (!DATABASE_URL) {
  console.error("Falta DATABASE_URL en apps/api/.env.");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const manifest = JSON.parse(fs.readFileSync("webp-productos/manifest.json", "utf8"));
const matchData = JSON.parse(fs.readFileSync("webp-productos/kiron-match.json", "utf8"));

/* 1. Crear bucket público si no existe */
const { data: buckets, error: listErr } = await supabase.storage.listBuckets();
if (listErr) throw listErr;
if (!buckets.some((b) => b.name === BUCKET)) {
  const { error: createErr } = await supabase.storage.createBucket(BUCKET, {
    public: true,
    allowedMimeTypes: ["image/webp", "image/png", "image/jpeg"],
    fileSizeLimit: "5MB",
  });
  if (createErr) throw createErr;
  console.log(`Bucket público "${BUCKET}" creado.`);
} else {
  console.log(`Bucket "${BUCKET}" ya existe.`);
}

/* 2. Subir todos los WebP en lotes de 10 */
const uploadBatch = async (folder, items) => {
  const urls = {};
  const CONCURRENCY = 10;
  let done = 0;
  for (let i = 0; i < items.length; i += CONCURRENCY) {
    const slice = items.slice(i, i + CONCURRENCY);
    await Promise.all(
      slice.map(async (item) => {
        const storagePath = `${folder}/${item.file}`;
        const buf = fs.readFileSync(path.resolve(item.webp));
        const { error } = await supabase.storage.from(BUCKET).upload(storagePath, buf, {
          contentType: "image/webp",
          cacheControl: "31536000",
          upsert: true,
        });
        if (error) throw new Error(`Error subiendo ${storagePath}: ${error.message}`);
        const { data } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
        urls[item.file] = data.publicUrl;
        done++;
      }),
    );
    process.stdout.write(`\rSubiendo ${folder}: ${done}/${items.length}`);
  }
  console.log("");
  return urls;
};

const kironUrls = await uploadBatch("kiron", manifest.kiron);
const petsUrls = await uploadBatch("petspharma", manifest.petspharma);

fs.writeFileSync(
  "webp-productos/urls-subidas.json",
  JSON.stringify({ bucket: BUCKET, kiron: kironUrls, petspharma: petsUrls }, null, 2),
);

/* 3. Actualizar public.productos con las URLs públicas de Kirón */
const sql = postgres(DATABASE_URL, { prepare: false, connect_timeout: 10, ssl: "require" });
try {
  let updated = 0;
  for (const [slug, entry] of Object.entries(matchData.matched)) {
    const mainUrl = kironUrls[entry.main];
    const galleryUrls = entry.gallery.map((f) => kironUrls[f]).filter(Boolean);
    if (!mainUrl) continue;
    await sql`UPDATE public.productos SET imagen = ${mainUrl}, imagenes = ${galleryUrls} WHERE slug = ${slug}`;
    updated++;
  }
  console.log(`Listo: ${updated} productos actualizados en public.productos.`);
} finally {
  await sql.end();
}
