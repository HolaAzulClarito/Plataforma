/* Catálogo y red comercial: datos reales de kironmexico.com, solo lectura.
   Fuente: Postgres si DATABASE_URL está configurada (fase 1 de ADR-007); si no, el store en memoria (ADR-003).
   Con base de datos configurada no hay respaldo a los JSON: una falla responde 503 (decisión del 02/12/2026). */
import type { CountriesResponse, Distributor, Product, ProductDetail, RepsResponse, Video } from "@kiron/shared";
import { db } from "../../store";
import { notFound } from "../../lib/http";
import { hasDatabase, withDb } from "../../lib/db";
import { memoryRepo, pgRepo, type CatalogRepo } from "./repository";

/* Se decide en cada llamada: así los tests pueden cambiar de fuente sin reiniciar el módulo. */
const read = <T>(fn: (r: CatalogRepo) => Promise<T>): Promise<T> => (hasDatabase() ? withDb((d) => fn(pgRepo(d))) : fn(memoryRepo));

export const listCategories = async (): Promise<string[]> => read((r) => r.categories());
export const listProducts = async (): Promise<Product[]> => read((r) => r.products());

/* Relacionados declarados o, si no hay, hasta 4 de la misma categoría. */
export const productDetail = async (slug: string): Promise<ProductDetail> => {
  const all = await listProducts();
  const product = all.find((p) => p.slug === slug);
  if (!product) throw notFound("Producto no encontrado");
  const declared = (product.related ?? []).map((s) => all.find((p) => p.slug === s)).filter((p): p is Product => !!p);
  const related = declared.length ? declared : all.filter((p) => p.cat === product.cat && p.slug !== slug).slice(0, 4);
  return { product, related };
};

export const listReps = async (): Promise<RepsResponse> => read((r) => r.reps());
/* Distribuidores: datos de ejemplo, fuera de la fase 1. Siguen en memoria. */
export const listDistributors = async (): Promise<Distributor[]> => db().distribuidores;
export const listCountries = async (): Promise<CountriesResponse> => read((r) => r.countries());
export const listVideos = async (): Promise<Video[]> => read((r) => r.videos());
