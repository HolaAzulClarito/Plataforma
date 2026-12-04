/* Reglas de productos administrables (ADR-009). Front y API las reutilizan; no se duplican.
   Dos formas del mismo producto:
   - compacta (Product): sin valores por defecto ni vacíos. Es la que guarda el store, devuelve Postgres y ve el sitio;
     así los productos semilla salen idénticos a productos.json.
   - expandida (AdminProduct): con los defaults llenos, para el administrador. */
import { normalize, slugify } from "./format";
import type { InventoryStatus, Product, ProductStatus } from "./types";

export const PRODUCT_STATUS: readonly ProductStatus[] = ["published", "draft"];
export const INVENTORY_STATUS: readonly InventoryStatus[] = ["in_stock", "out_of_stock", "on_backorder"];

export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = { published: "Publicado", draft: "Borrador" };
export const INVENTORY_STATUS_LABEL: Record<InventoryStatus, string> = { in_stock: "En existencia", out_of_stock: "Agotado", on_backorder: "Bajo pedido" };

/* Límites compartidos por el editor y la validación de la API. */
export const PRODUCT_IMAGE_MAX_BYTES = 1024 * 1024;
export const PRODUCT_IMAGE_MAX = 8;
export const PRODUCT_IMAGES_TOTAL_BYTES = 3.5 * 1024 * 1024;
export const PRODUCT_IMAGE_TYPES = ["jpeg", "png", "webp"] as const;

export type AdminProduct = Product & {
  status: ProductStatus;
  inventoryStatus: InventoryStatus;
  images: string[];
  categories: string[];
};

export const expandProduct = (p: Product): AdminProduct => ({
  ...p,
  status: p.status ?? "published",
  inventoryStatus: p.inventoryStatus ?? "in_stock",
  images: p.images ?? [],
  categories: p.categories ?? [],
});

/* Campos obligatorios: siempre se conservan, aunque estén vacíos. */
const REQUIRED = new Set(["name", "slug", "cat", "img"]);

export const compactProduct = (p: Product): Product => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) {
    if (REQUIRED.has(k)) {
      out[k] = v;
      continue;
    }
    if (v === undefined || v === null || v === "" || v === false) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (k === "status" && v === "published") continue;
    if (k === "inventoryStatus" && v === "in_stock") continue;
    out[k] = v;
  }
  return out as unknown as Product;
};

/* Se ve en el sitio si no es borrador y su fecha de publicación ya pasó (o no tiene). */
export const isPublic = (p: Pick<Product, "status" | "publishedAt">, now: Date): boolean => {
  if ((p.status ?? "published") === "draft") return false;
  if (!p.publishedAt) return true;
  const t = new Date(p.publishedAt).getTime();
  return Number.isNaN(t) || t <= now.getTime();
};

/* Publicado con fecha futura. */
export const isScheduled = (p: Pick<Product, "status" | "publishedAt">, now: Date): boolean =>
  (p.status ?? "published") === "published" && !!p.publishedAt && new Date(p.publishedAt).getTime() > now.getTime();

/* Slug libre a partir de base: base, base-2, base-3… */
export const uniqueSlug = (base: string, taken: Iterable<string>): string => {
  const set = new Set(taken);
  const b = slugify(base) || "producto";
  if (!set.has(b)) return b;
  for (let i = 2; ; i++) {
    const s = `${b}-${i}`;
    if (!set.has(s)) return s;
  }
};

/* Imagen principal seguida de la galería, sin vacíos ni repetidas. */
export const productGallery = (p: Pick<Product, "img" | "images">): string[] => [...new Set([p.img, ...(p.images ?? [])].filter(Boolean))];

/* Todas las categorías del producto: la principal primero. */
export const productCategories = (p: Pick<Product, "cat" | "categories">): string[] => [...new Set([p.cat, ...(p.categories ?? [])].filter(Boolean))];

/* Búsqueda del administrador por nombre o SKU, sin acentos. */
export const matchesProduct = (p: Pick<Product, "name" | "sku">, q: string): boolean => {
  const n = normalize(q.trim());
  return !n || normalize(p.name).includes(n) || normalize(p.sku ?? "").includes(n);
};

/* Bloques de la descripción larga: "## Título" abre una sección; las líneas en blanco separan párrafos. Sin HTML. */
export type DescBlock = { kind: "h"; text: string } | { kind: "p"; text: string };
export const descBlocks = (desc: string | undefined): DescBlock[] => {
  const out: DescBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "p", text: para.join("\n") });
    para = [];
  };
  for (const raw of (desc ?? "").split(/\r?\n/)) {
    const line = raw.trimEnd();
    const h = /^##\s+(.+)$/.exec(line.trim());
    if (h) {
      flush();
      out.push({ kind: "h", text: h[1]!.trim() });
    } else if (!line.trim()) flush();
    else para.push(line.trim());
  }
  flush();
  return out;
};

/* Secciones sugeridas del editor de la descripción completa. */
export const DESC_SECTIONS = ["Indicaciones", "Especies", "Composición", "Dosis"] as const;
