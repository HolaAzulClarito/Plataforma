/* Lectura del catálogo y la red comercial. Dos fuentes con la misma salida:
   - memoria: los JSON reales cargados en el store (ADR-003);
   - Postgres: las tablas de 20261201000000_catalogo.sql, cargadas con supabase/seed.sql (fase 1 de ADR-007).
   tests/catalogo-db.test.ts comprueba que ambas devuelven exactamente lo mismo. */
import { asc } from "drizzle-orm";
import type { CountriesResponse, Product, RepPerson, RepsResponse, Video } from "@kiron/shared";
import { categorias, paises, productos, representantes, videos, zonasRepresentacion } from "../../db/schema";
import { db as store } from "../../store";
import type { Db } from "../../lib/db";

export interface CatalogRepo {
  categories(): Promise<string[]>;
  products(): Promise<Product[]>;
  reps(): Promise<RepsResponse>;
  countries(): Promise<CountriesResponse>;
  videos(): Promise<Video[]>;
}

export const memoryRepo: CatalogRepo = {
  categories: async () => store().categorias,
  products: async () => store().productos,
  reps: async () => store().representantes,
  countries: async () => store().paises,
  videos: async () => store().videos,
};

type ProductRow = typeof productos.$inferSelect;

/* Misma forma que productos.json: los opcionales solo aparecen si tienen valor, y isNew/featured solo si son true. */
export const toProduct = (r: ProductRow): Product => {
  const p: Product = { name: r.nombre, slug: r.slug, cat: r.categoria, img: r.imagen };
  if (r.esNuevo) p.isNew = true;
  if (r.destacado) p.featured = true;
  if (r.activo !== null) p.active = r.activo;
  if (r.forma !== null) p.form = r.forma;
  if (r.especies !== null) p.species = r.especies;
  if (r.presentacion !== null) p.pres = r.presentacion;
  if (r.via !== null) p.via = r.via;
  if (r.registro !== null) p.reg = r.registro;
  if (r.descripcion !== null) p.desc = r.descripcion;
  if (r.relacionados !== null) p.related = r.relacionados;
  if (r.indicaciones !== null) p.indications = r.indicaciones;
  return p;
};

export const pgRepo = (db: Db): CatalogRepo => ({
  categories: async () => (await db.select({ nombre: categorias.nombre }).from(categorias).orderBy(asc(categorias.orden), asc(categorias.nombre))).map((r) => r.nombre),

  products: async () => (await db.select().from(productos).orderBy(asc(productos.orden), asc(productos.slug))).map(toProduct),

  reps: async () => {
    const zonas = await db.select().from(zonasRepresentacion).orderBy(asc(zonasRepresentacion.orden), asc(zonasRepresentacion.id));
    const gente = await db.select().from(representantes).orderBy(asc(representantes.orden), asc(representantes.id));
    const persona = (p: typeof representantes.$inferSelect): RepPerson => [p.nombre, p.puesto, p.usuario, p.telefono];
    return {
      zonas: zonas.map((z) => ({ zone: z.zona, states: z.estados, people: gente.filter((p) => p.zonaId === z.id).map(persona) })),
      nacionales: gente.filter((p) => p.zonaId === null).map(persona),
    };
  },

  countries: async () => {
    const rows = await db.select().from(paises).orderBy(asc(paises.orden), asc(paises.nombre));
    return {
      activos: rows.filter((r) => r.estado === "activo").map((r) => r.nombre),
      proximamente: rows.filter((r) => r.estado === "proximamente").map((r) => r.nombre),
    };
  },

  videos: async () =>
    (await db.select().from(videos).orderBy(asc(videos.orden), asc(videos.youtubeId))).map((v): Video => (v.etiqueta === null ? [v.titulo, v.youtubeId] : [v.titulo, v.youtubeId, v.etiqueta])),
});
