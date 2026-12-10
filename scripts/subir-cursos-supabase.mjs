/* Sube las portadas (imagenes/) y adjuntos (archivos/) de Kiron_Cursos_TutorLMS_09-12-2026
   al bucket público "cursos" en Supabase Storage.
   Uso: node --env-file=apps/api/.env scripts/subir-cursos-supabase.mjs */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUCKET = "cursos";
const SRC_DIR = "Kiron_Cursos_TutorLMS_09-12-2026";

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en apps/api/.env.");
  process.exit(1);
}

const MIME = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".mp4": "video/mp4",
};

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

/* 1. Crear bucket público "cursos" si no existe */
const ALLOWED_MIME = ["image/webp", "image/png", "image/jpeg", "application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "video/mp4"];
const { data: buckets, error: listErr } = await supabase.storage.listBuckets();
if (listErr) throw listErr;
if (!buckets.some((b) => b.name === BUCKET)) {
  const { error: createErr } = await supabase.storage.createBucket(BUCKET, {
    public: true,
    allowedMimeTypes: ALLOWED_MIME,
    fileSizeLimit: "50MB",
  });
  if (createErr) throw createErr;
  console.log(`Bucket público "${BUCKET}" creado.`);
} else {
  const { error: updErr } = await supabase.storage.updateBucket(BUCKET, {
    public: true,
    allowedMimeTypes: ALLOWED_MIME,
    fileSizeLimit: "50MB",
  });
  if (updErr) throw updErr;
  console.log(`Bucket "${BUCKET}" actualizado.`);
}

/* 2. Reunir todos los archivos de imagenes/ y archivos/ */
const walk = (dir) => {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
};

const imgFiles = walk(path.join(SRC_DIR, "imagenes")).map((full) => ({
  local: full,
  rel: path.relative(SRC_DIR, full).replace(/\\/g, "/"),
  storagePath: "portadas/" + path.basename(full),
}));

const attachFiles = walk(path.join(SRC_DIR, "archivos")).map((full) => {
  const rel = path.relative(SRC_DIR, full).replace(/\\/g, "/");
  return {
    local: full,
    rel,
    storagePath: "adjuntos/" + rel.replace(/^archivos\//, ""),
  };
});

const all = [...imgFiles, ...attachFiles];
console.log(`Subiendo ${imgFiles.length} portadas y ${attachFiles.length} adjuntos (${all.length} archivos)...`);

const urls = {};
const CONCURRENCY = 6;
let done = 0;

for (let i = 0; i < all.length; i += CONCURRENCY) {
  const slice = all.slice(i, i + CONCURRENCY);
  await Promise.all(
    slice.map(async (item) => {
      const ext = path.extname(item.local).toLowerCase();
      const contentType = MIME[ext] || "application/octet-stream";
      const buf = fs.readFileSync(item.local);
      const { error } = await supabase.storage.from(BUCKET).upload(item.storagePath, buf, {
        contentType,
        cacheControl: "31536000",
        upsert: true,
      });
      if (error) throw new Error(`Error subiendo ${item.storagePath}: ${error.message}`);
      const { data } = supabase.storage.from(BUCKET).getPublicUrl(item.storagePath);
      urls[item.rel] = data.publicUrl;
      done++;
      if (done % 20 === 0 || done === all.length) console.log(`  ${done}/${all.length} subidos`);
    }),
  );
}

const outManifest = path.join(SRC_DIR, "storage-urls.json");
fs.writeFileSync(outManifest, JSON.stringify(urls, null, 2));
console.log(`Manifiesto guardado en ${outManifest} (${Object.keys(urls).length} URLs).`);
