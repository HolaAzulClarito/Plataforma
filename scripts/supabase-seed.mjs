/* Genera supabase/seed.sql a partir de los JSON reales de la API (apps/api/src/data/real), para que el catálogo
   tenga una sola fuente de verdad mientras conviven el store en memoria y Supabase (ADR-007).
   Uso: npm run supabase:seed   (luego: supabase db reset, o pegar el archivo en el SQL Editor). */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const real = (f) => JSON.parse(readFileSync(join(root, "apps", "api", "src", "data", "real", f), "utf8"));

const q = (v) => (v === undefined || v === null ? "null" : `'${String(v).replace(/'/g, "''")}'`);
const b = (v) => (v ? "true" : "false");
const arr = (v) => (Array.isArray(v) && v.length ? `array[${v.map(q).join(", ")}]::text[]` : "null");
const insert = (table, cols, rows) =>
  rows.length ? `insert into public.${table} (${cols.join(", ")}) values\n  ${rows.map((r) => `(${r.join(", ")})`).join(",\n  ")};\n` : "";

const categorias = real("categorias.json");
const productos = real("productos.json");
const paises = real("paises.json");
const reps = real("representantes.json");
const videos = real("videos.json");

/* La FK productos.categoria exige que cada categoría exista: se valida antes de generar. */
const faltantes = [...new Set(productos.map((p) => p.cat))].filter((c) => !categorias.includes(c));
if (faltantes.length) throw new Error(`Categorías usadas por productos que no están en categorias.json: ${faltantes.join(", ")}`);

let sql = `-- Generado por scripts/supabase-seed.mjs. No editar a mano: cambia los JSON y vuelve a generar.\n`;
sql += `begin;\n`;
sql += `truncate public.representantes, public.zonas_representacion, public.productos, public.categorias, public.paises, public.videos restart identity cascade;\n\n`;

sql += insert("categorias", ["nombre", "orden"], categorias.map((c, i) => [q(c), i]));
sql += insert(
  "productos",
  ["slug", "nombre", "categoria", "imagen", "es_nuevo", "destacado", "activo", "forma", "especies", "presentacion", "via", "registro", "descripcion", "indicaciones", "relacionados", "orden"],
  productos.map((p, i) => [q(p.slug), q(p.name), q(p.cat), q(p.img), b(p.isNew), b(p.featured), q(p.active), q(p.form), arr(p.species), q(p.pres), q(p.via), q(p.reg), q(p.desc), arr(p.indications), arr(p.related), i]),
);
sql += insert(
  "paises",
  ["nombre", "estado", "orden"],
  [...paises.activos.map((c, i) => [q(c), q("activo"), i]), ...paises.proximamente.map((c, i) => [q(c), q("proximamente"), i])],
);
sql += insert("zonas_representacion", ["zona", "estados", "orden"], reps.zonas.map((z, i) => [q(z.zone), q(z.states), i]));
/* Las personas se ligan a su zona por nombre (el id es identity). */
const persona = (p, i, zona) => [zona ? `(select id from public.zonas_representacion where zona = ${q(zona)})` : "null", q(p[0]), q(p[1]), q(p[2]), q(p[3]), i];
sql += insert(
  "representantes",
  ["zona_id", "nombre", "puesto", "usuario", "telefono", "orden"],
  [...reps.zonas.flatMap((z) => z.people.map((p, i) => persona(p, i, z.zone))), ...reps.nacionales.map((p, i) => persona(p, i, null))],
);
sql += insert("videos", ["youtube_id", "titulo", "etiqueta", "orden"], videos.map((v, i) => [q(v[1]), q(v[0]), q(v[2]), i]));
sql += `commit;\n`;

writeFileSync(join(root, "supabase", "seed.sql"), sql);
console.log(`supabase/seed.sql: ${categorias.length} categorías, ${productos.length} productos, ${reps.zonas.length} zonas, ${videos.length} videos`);
