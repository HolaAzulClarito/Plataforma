/* Descarga las imágenes de descripciones/portadas de cursos que todavía apuntan a
   kironmexico.com/wp-content/uploads/..., las sube al bucket público "cursos" de Supabase Storage
   (bajo descripciones/<ruta-wp>) y actualiza tanto public.academia_cursos en Supabase como los
   seeds/JSON locales para no depender del cPanel de WordPress.

   Uso: node --env-file=apps/api/.env scripts/migrar-imagenes-descripciones.mjs */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DATABASE_URL = process.env.DATABASE_URL;
const BUCKET = "cursos";
const LOCAL_DIR = path.join("Kiron_Cursos_TutorLMS_09-12-2026", "descripciones");
const MANIFEST_PATH = path.join("Kiron_Cursos_TutorLMS_09-12-2026", "descripciones-storage-urls.json");

const LOCAL_FILES = [
  "supabase/cursos-seed.sql",
  "apps/api/src/data/real/cursos.json",
  "Kiron_Cursos_TutorLMS_09-12-2026/cursos.json",
];

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en apps/api/.env.");
  process.exit(1);
}

const MIME = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};

const WP_RE = /https?:\/\/kironmexico\.com\/wp-content\/uploads\/[^\s"'<>\\)]+/gi;

const collectUrls = (text, set) => {
  if (!text) return;
  for (const m of text.matchAll(WP_RE)) set.add(m[0]);
};

const storagePathFor = (url) => {
  const u = new URL(url);
  const rel = decodeURIComponent(u.pathname)
    .replace(/^\/wp-content\/uploads\//i, "")
    .replace(/[^a-zA-Z0-9/._-]+/g, "-")
    .replace(/^\/+/, "");
  return `descripciones/${rel}`;
};

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const sql = DATABASE_URL ? postgres(DATABASE_URL, { max: 2, prepare: false }) : null;

try {
  /* 1. Reunir todas las URLs wp-content de los archivos locales y de la tabla public.academia_cursos */
  const urls = new Set();
  for (const file of LOCAL_FILES) {
    if (fs.existsSync(file)) collectUrls(fs.readFileSync(file, "utf8"), urls);
  }

  let dbRows = [];
  if (sql) {
    dbRows = await sql`select id, slug, descripcion, portada from public.academia_cursos`;
    for (const r of dbRows) {
      collectUrls(r.descripcion, urls);
      collectUrls(r.portada, urls);
    }
    console.log(`Leídos ${dbRows.length} cursos desde public.academia_cursos.`);
  } else {
    console.log("Sin DATABASE_URL: se actualizarán solo archivos locales y Storage.");
  }

  const list = [...urls].sort();
  console.log(`Encontradas ${list.length} URLs únicas de wp-content/uploads.`);
  if (!list.length) {
    console.log("No hay URLs pendientes por migrar.");
    process.exit(0);
  }

  /* 2. Descargar de kironmexico.com (o usar respaldo local si ya existe) y subir a Supabase Storage */
  const mapping = {};
  const failed = [];
  const CONCURRENCY = 5;
  let done = 0;

  for (let i = 0; i < list.length; i += CONCURRENCY) {
    const slice = list.slice(i, i + CONCURRENCY);
    await Promise.all(
      slice.map(async (oldUrl) => {
        const storagePath = storagePathFor(oldUrl);
        const localFile = path.join(LOCAL_DIR, storagePath.replace(/^descripciones\//, ""));
        const ext = path.extname(storagePath).toLowerCase();

        let buf;
        let contentType = MIME[ext] || "application/octet-stream";

        if (fs.existsSync(localFile) && fs.statSync(localFile).size > 0) {
          buf = fs.readFileSync(localFile);
        } else {
          const res = await fetch(oldUrl, {
            headers: { "User-Agent": "Kiron-Migration/1.0" },
          });
          if (!res.ok) {
            failed.push({ url: oldUrl, status: res.status });
            return;
          }
          const ct = res.headers.get("content-type")?.split(";")[0]?.trim();
          if (ct && ct.startsWith("image/")) contentType = ct;
          buf = Buffer.from(await res.arrayBuffer());
          fs.mkdirSync(path.dirname(localFile), { recursive: true });
          fs.writeFileSync(localFile, buf);
        }

        const { error } = await supabase.storage.from(BUCKET).upload(storagePath, buf, {
          contentType,
          cacheControl: "31536000",
          upsert: true,
        });
        if (error) {
          failed.push({ url: oldUrl, error: error.message });
          return;
        }
        const { data } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
        mapping[oldUrl] = data.publicUrl;
        done++;
        if (done % 10 === 0 || done === list.length) {
          console.log(`  ${done}/${list.length} migradas`);
        }
      }),
    );
  }

  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(mapping, null, 2));
  console.log(`Manifiesto guardado en ${MANIFEST_PATH} (${Object.keys(mapping).length} URLs).`);

  if (failed.length) {
    console.warn(`Fallaron ${failed.length} URLs:`);
    for (const f of failed) console.warn("  -", f);
  }

  const replaceAll = (text) => {
    if (!text) return text;
    return text.replace(WP_RE, (match) => mapping[match] ?? match);
  };

  /* 3. Actualizar public.academia_cursos en Supabase */
  if (sql && Object.keys(mapping).length) {
    let updated = 0;
    for (const r of dbRows) {
      const nextDesc = replaceAll(r.descripcion);
      const nextPortada = replaceAll(r.portada);
      if (nextDesc !== r.descripcion || nextPortada !== r.portada) {
        await sql`update public.academia_cursos set descripcion = ${nextDesc}, portada = ${nextPortada} where id = ${r.id}`;
        updated++;
        console.log(`  BD actualizada: ${r.slug}`);
      }
    }
    console.log(`Cursos actualizados en Supabase: ${updated}.`);
  }

  /* 4. Actualizar archivos locales (seed SQL y JSONs) */
  for (const file of LOCAL_FILES) {
    if (!fs.existsSync(file)) continue;
    const before = fs.readFileSync(file, "utf8");
    const after = replaceAll(before);
    if (after !== before) {
      fs.writeFileSync(file, after, "utf8");
      console.log(`Archivo actualizado: ${file}`);
    }
  }
} finally {
  if (sql) await sql.end();
}

