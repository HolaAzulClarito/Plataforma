/* Catálogo y red comercial: datos reales de kironmexico.com.
   Fuente: Postgres si DATABASE_URL está configurada (fase 1 de ADR-007); si no, el store en memoria (ADR-003).
   Con base de datos configurada no hay respaldo a los JSON: una falla responde 503 (decisión del 02/12/2026).
   Productos administrables (ADR-009): el sitio solo ve los que cumplen isPublic(); el administrador ve todos. */
import {
  compactProduct,
  expandProduct,
  isPublic,
  matchesProduct,
  normalize,
  productCategories,
  uniqueSlug,
  type AdminProduct,
  type AdminProductList,
  type CategoriaAdmin,
  type CountriesResponse,
  type Distributor,
  type Product,
  type ProductDetail,
  type RepsResponse,
  type Video,
} from "@kiron/shared";
import { db } from "../../store";
import { env } from "../../env";
import { badRequest, conflict, notFound } from "../../lib/http";
import { now } from "../../lib/clock";
import { hasDatabase, withDb } from "../../lib/db";
import { memoryRepo, pgRepo, type CatalogRepo } from "./repository";
import type { ProductListInput, ProductPatchInput, ProductSaveInput } from "./schemas";

/* Caché en memoria (60s) para lecturas de Postgres: evita repetir consultas de catálogo en cada visita.
   En tests (NODE_ENV === "test") o en modo memoria no se usa para mantener aislamiento total. */
const CATALOG_TTL_MS = 60_000;
const catalogCache = new Map<string, { value: unknown; at: number }>();
const catalogInFlight = new Map<string, Promise<unknown>>();

export const invalidateCatalogCache = (key?: string): void => {
  if (key) {
    catalogCache.delete(key);
    catalogInFlight.delete(key);
  } else {
    catalogCache.clear();
    catalogInFlight.clear();
  }
};

/* Se decide en cada llamada: así los tests pueden cambiar de fuente sin reiniciar el módulo. */
const read = <T>(fn: (r: CatalogRepo) => Promise<T>): Promise<T> => (hasDatabase() ? withDb((d) => fn(pgRepo(d))) : fn(memoryRepo));

const cachedRead = async <T>(key: string, fn: (r: CatalogRepo) => Promise<T>): Promise<T> => {
  if (!hasDatabase() || env.NODE_ENV === "test") return read(fn);
  const hit = catalogCache.get(key);
  if (hit && Date.now() - hit.at < CATALOG_TTL_MS) return hit.value as T;
  const pending = catalogInFlight.get(key);
  if (pending) return pending as Promise<T>;
  const promise = read(fn)
    .then((value) => {
      catalogCache.set(key, { value, at: Date.now() });
      return value;
    })
    .finally(() => {
      catalogInFlight.delete(key);
    });
  catalogInFlight.set(key, promise);
  return promise;
};

export const listCategories = async (): Promise<string[]> => cachedRead("categories", (r) => r.categories());
const allProducts = async (): Promise<Product[]> => cachedRead("products", (r) => r.products());
export const listProducts = async (): Promise<Product[]> => {
  const t = now();
  return (await allProducts()).filter((p) => isPublic(p, t));
};

/* Relacionados declarados o, si no hay, hasta 4 de la misma categoría. Borradores y programados no existen para el sitio. */
export const productDetail = async (slug: string): Promise<ProductDetail> => {
  const all = await listProducts();
  const product = all.find((p) => p.slug === slug);
  if (!product) throw notFound("Producto no encontrado");
  const declared = (product.related ?? []).map((s) => all.find((p) => p.slug === s)).filter((p): p is Product => !!p);
  const related = declared.length ? declared : all.filter((p) => !!product.cat && p.cat === product.cat && p.slug !== slug).slice(0, 4);
  return { product, related };
};

export const listReps = async (): Promise<RepsResponse> => cachedRead("reps", (r) => r.reps());
/* Administración de representantes: guarda la página completa y devuelve lo que quedó. */
export const saveReps = async (body: RepsResponse): Promise<RepsResponse> => {
  await read((r) => r.saveReps(body));
  invalidateCatalogCache("reps");
  return listReps();
};
/* Distribuidores: datos de ejemplo, fuera de la fase 1. Siguen en memoria. */
export const listDistributors = async (): Promise<Distributor[]> => db().distribuidores;
export const listCountries = async (): Promise<CountriesResponse> => cachedRead("countries", (r) => r.countries());
export const listVideos = async (): Promise<Video[]> => cachedRead("videos", (r) => r.videos());

/* ---------- Categorías (ADR-017) ---------- */

export const adminListCategories = async (): Promise<CategoriaAdmin[]> => {
  const [cats, all] = await Promise.all([listCategories(), allProducts()]);
  return cats.map((nombre) => ({ nombre, productos: all.filter((p) => productCategories(p).includes(nombre)).length }));
};

/* "Todos" es la opción del filtro del catálogo: no puede ser una categoría. */
export const createCategory = async (nombre: string): Promise<CategoriaAdmin[]> => {
  const n = normalize(nombre);
  if (n === "todos" || (await listCategories()).some((c) => normalize(c) === n)) throw conflict("Ya existe una categoría con ese nombre", { campos: ["nombre"] });
  await write((r) => r.createCategory(nombre));
  return adminListCategories();
};

/* Los productos no se borran: pierden la categoría. */
export const deleteCategory = async (nombre: string): Promise<CategoriaAdmin[]> => {
  if (!(await listCategories()).includes(nombre)) throw notFound("Categoría no encontrada");
  await write((r) => r.deleteCategory(nombre));
  return adminListCategories();
};

/* ---------- Administración de productos ---------- */

export const adminListProducts = async (q: ProductListInput): Promise<AdminProductList> => {
  const all = (await allProducts()).map(expandProduct);
  const items = all.filter(
    (p) =>
      matchesProduct(p, q.q ?? "") &&
      (!q.cat || productCategories(p).includes(q.cat)) &&
      (!q.status || p.status === q.status) &&
      (!q.inventory || p.inventoryStatus === q.inventory),
  );
  const published = all.filter((p) => p.status === "published").length;
  return { items, total: items.length, counts: { all: all.length, published, draft: all.length - published } };
};

const findProduct = async (slug: string): Promise<Product> => {
  const p = (await allProducts()).find((x) => x.slug === slug);
  if (!p) throw notFound("Producto no encontrado");
  return p;
};

export const adminGetProduct = async (slug: string): Promise<AdminProduct> => expandProduct(await findProduct(slug));

/* Reglas comunes de alta y edición. `current` = producto actual (edición) o null (alta). */
const checkProduct = async (p: Product, current: Product | null, all: Product[]): Promise<Product> => {
  const others = all.filter((x) => x.slug !== current?.slug);
  /* Publicar sin fecha = publicar ahora, solo al pasar de borrador (o alta) a publicado: los existentes sin fecha la conservan vacía. */
  const publishing = p.status === "published" && (current?.status ?? (current ? "published" : "draft")) === "draft";
  if (others.some((x) => x.slug === p.slug)) throw conflict("Ya existe un producto con esa dirección (slug)", { campos: ["slug"] });
  if (p.sku && others.some((x) => x.sku && x.sku.toLowerCase() === p.sku!.toLowerCase())) throw conflict("Ya existe un producto con ese SKU", { campos: ["sku"] });
  const cats = new Set(await listCategories());
  /* Sin principal, la primera adicional toma su lugar; sin ninguna, el producto queda sin categoría (ADR-017). */
  const cat = p.cat || p.categories?.[0] || "";
  if ((cat && !cats.has(cat)) || (p.categories ?? []).some((c) => !cats.has(c))) throw badRequest("La categoría no existe");
  const slugs = new Set(others.map((x) => x.slug));
  return compactProduct({
    ...p,
    cat,
    categories: (p.categories ?? []).filter((c) => c !== cat),
    images: [...new Set((p.images ?? []).filter((i) => i && i !== p.img))],
    related: (p.related ?? []).filter((s) => slugs.has(s)),
    /* Las fechas se guardan en ISO UTC, igual en memoria y en Postgres. */
    publishedAt: p.publishedAt ? new Date(p.publishedAt).toISOString() : publishing ? now().toISOString() : undefined,
  });
};

/* null en stock = quitar la cantidad. */
const fromInput = (base: Product, input: ProductPatchInput): Product => {
  const { stock, ...rest } = input;
  const p: Product = { ...base, ...rest };
  if (stock !== undefined) p.stock = stock ?? undefined;
  return p;
};

const write = async (fn: (r: CatalogRepo) => Promise<void>): Promise<void> => {
  await read(fn);
  invalidateCatalogCache();
};

export const createProduct = async (input: ProductSaveInput): Promise<AdminProduct> => {
  const all = await allProducts();
  const p = await checkProduct(fromInput({ name: "", slug: "", cat: "", img: "" }, input), null, all);
  await write((r) => r.createProduct(p));
  return adminGetProduct(p.slug);
};

export const updateProduct = async (slug: string, input: ProductPatchInput): Promise<AdminProduct> => {
  const all = await allProducts();
  const current = all.find((x) => x.slug === slug);
  if (!current) throw notFound("Producto no encontrado");
  const p = await checkProduct(fromInput(current, input), current, all);
  await write((r) => r.updateProduct(slug, p));
  return adminGetProduct(p.slug);
};

/* Copia como borrador, con slug libre y sin SKU (el SKU es único). */
export const duplicateProduct = async (slug: string): Promise<AdminProduct> => {
  const all = await allProducts();
  const src = all.find((x) => x.slug === slug);
  if (!src) throw notFound("Producto no encontrado");
  const copy: Product = { ...src, name: `${src.name} (copia)`.slice(0, 160), slug: uniqueSlug(`${slug}-copia`, all.map((x) => x.slug)), status: "draft", sku: undefined, publishedAt: undefined };
  const p = compactProduct(copy);
  await write((r) => r.createProduct(p));
  return adminGetProduct(p.slug);
};

export const deleteProduct = async (slug: string): Promise<void> => {
  await findProduct(slug);
  await write((r) => r.deleteProduct(slug));
};
