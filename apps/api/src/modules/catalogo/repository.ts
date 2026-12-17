/* Lectura del catálogo y la red comercial. Dos fuentes con la misma salida:
   - memoria: los JSON reales cargados en el store (ADR-003);
   - Postgres: las tablas de 20261201000000_catalogo.sql, cargadas con supabase/seed.sql (fase 1 de ADR-007).
   tests/catalogo-db.test.ts comprueba que ambas devuelven exactamente lo mismo.
   Escritura: productos (ADR-009), en forma compacta (compactProduct), y representantes, que se reemplazan completos. */
import { asc, eq, max, sql } from "drizzle-orm";
import { compactProduct, productCategories, type CountriesResponse, type Product, type RepPerson, type RepsResponse, type Video } from "@kiron/shared";
import { categorias, paises, productos, representantes, videos, zonasRepresentacion } from "../../db/schema";
import { db as store } from "../../store";
import type { Db } from "../../lib/db";

export interface CatalogRepo {
  categories(): Promise<string[]>;
  products(): Promise<Product[]>;
  /* La nueva va al final. */
  createCategory(nombre: string): Promise<void>;
  /* Borra la categoría y la quita de los productos; si era la principal, la primera adicional toma su lugar. */
  deleteCategory(nombre: string): Promise<void>;
  reps(): Promise<RepsResponse>;
  countries(): Promise<CountriesResponse>;
  videos(): Promise<Video[]>;
  createProduct(p: Product): Promise<void>;
  /* Reemplaza el producto `slug` por `p`. Si el slug cambia, actualiza los `related` que lo citaban. */
  updateProduct(slug: string, p: Product): Promise<void>;
  /* Borra el producto y lo quita de los `related` de los demás. */
  deleteProduct(slug: string): Promise<void>;
  /* Reemplaza zonas y personas; el orden de las listas es el orden de la página. */
  saveReps(r: RepsResponse): Promise<void>;
}

/* Cambia o quita (to = null) un slug en los relacionados de un producto. */
const relinkProduct = (p: Product, from: string, to: string | null): Product => {
  if (!p.related?.includes(from)) return p;
  const related = to === null ? p.related.filter((s) => s !== from) : p.related.map((s) => (s === from ? to : s));
  return compactProduct({ ...p, related });
};

const withoutCategory = (p: Product, nombre: string): Product => {
  const [cat = "", ...categories] = productCategories(p).filter((c) => c !== nombre);
  return compactProduct({ ...p, cat, categories });
};

export const memoryRepo: CatalogRepo = {
  categories: async () => store().categorias,
  products: async () => store().productos,
  reps: async () => store().representantes,
  countries: async () => store().paises,
  videos: async () => store().videos,
  createCategory: async (nombre) => {
    store().categorias = [...store().categorias, nombre];
  },
  deleteCategory: async (nombre) => {
    const st = store();
    st.categorias = st.categorias.filter((c) => c !== nombre);
    st.productos = st.productos.map((p) => (productCategories(p).includes(nombre) ? withoutCategory(p, nombre) : p));
  },
  createProduct: async (p) => {
    store().productos.push(compactProduct(p));
  },
  updateProduct: async (slug, p) => {
    const st = store();
    st.productos = st.productos.map((x) => (x.slug === slug ? compactProduct(p) : slug !== p.slug ? relinkProduct(x, slug, p.slug) : x));
  },
  deleteProduct: async (slug) => {
    const st = store();
    st.productos = st.productos.filter((x) => x.slug !== slug).map((x) => relinkProduct(x, slug, null));
  },
  saveReps: async (r) => {
    store().representantes = structuredClone(r);
  },
};

type ProductRow = typeof productos.$inferSelect;

/* Misma forma que productos.json: los opcionales solo aparecen si tienen valor, y isNew/featured solo si son true. */
export const toProduct = (r: ProductRow): Product => {
  const p: Product = { name: r.nombre, slug: r.slug, cat: r.categoria ?? "", img: r.imagen };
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
  if (r.descripcionCorta !== null) p.shortDesc = r.descripcionCorta;
  p.images = r.imagenes;
  p.categories = r.categoriasExtra;
  p.inventoryStatus = r.inventario;
  if (r.existencias !== null) p.stock = r.existencias;
  if (r.sku !== null) p.sku = r.sku;
  p.status = r.estado;
  if (r.publicadoEn !== null) p.publishedAt = r.publicadoEn.toISOString();
  return compactProduct(p);
};

/* Producto -> columnas (sin slug ni orden). Los opcionales vacíos van como null. */
const toRow = (input: Product) => {
  const p = compactProduct(input);
  return {
    slug: p.slug,
    nombre: p.name,
    categoria: p.cat || null,
    imagen: p.img,
    esNuevo: !!p.isNew,
    destacado: !!p.featured,
    activo: p.active ?? null,
    forma: p.form ?? null,
    especies: p.species ?? null,
    presentacion: p.pres ?? null,
    via: p.via ?? null,
    registro: p.reg ?? null,
    descripcion: p.desc ?? null,
    indicaciones: p.indications ?? null,
    relacionados: p.related ?? null,
    descripcionCorta: p.shortDesc ?? null,
    imagenes: p.images ?? [],
    categoriasExtra: p.categories ?? [],
    inventario: p.inventoryStatus ?? "in_stock",
    existencias: p.stock ?? null,
    sku: p.sku ?? null,
    estado: p.status ?? "published",
    publicadoEn: p.publishedAt ? new Date(p.publishedAt) : null,
  };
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

  createCategory: async (nombre) => {
    const [m] = await db.select({ orden: max(categorias.orden) }).from(categorias);
    await db.insert(categorias).values({ nombre, orden: (m?.orden ?? -1) + 1 });
  },

  deleteCategory: async (nombre) => {
    const resto = sql`array_remove(${productos.categoriasExtra}, ${nombre}::text)`;
    await db.transaction(async (tx) => {
      await tx
        .update(productos)
        .set({ categoria: sql`(${resto})[1]`, categoriasExtra: sql`(${resto})[2:]` })
        .where(eq(productos.categoria, nombre));
      await tx
        .update(productos)
        .set({ categoriasExtra: resto })
        .where(sql`${nombre}::text = any(${productos.categoriasExtra})`);
      await tx.delete(categorias).where(eq(categorias.nombre, nombre));
    });
  },

  /* Los nuevos van al final del catálogo. */
  createProduct: async (p) => {
    const [m] = await db.select({ orden: max(productos.orden) }).from(productos);
    await db.insert(productos).values({ ...toRow(p), orden: (m?.orden ?? -1) + 1 });
  },

  updateProduct: async (slug, p) => {
    await db.transaction(async (tx) => {
      await tx
        .update(productos)
        .set({ ...toRow(p), actualizadoEn: sql`now()` })
        .where(eq(productos.slug, slug));
      if (slug !== p.slug)
        await tx
          .update(productos)
          .set({ relacionados: sql`array_replace(${productos.relacionados}, ${slug}::text, ${p.slug}::text)` })
          .where(sql`${slug}::text = any(${productos.relacionados})`);
    });
  },

  /* Si el producto era el único relacionado, queda '{}'; toProduct lo omite igual que el store. */
  deleteProduct: async (slug) => {
    await db.transaction(async (tx) => {
      await tx.delete(productos).where(eq(productos.slug, slug));
      await tx
        .update(productos)
        .set({ relacionados: sql`array_remove(${productos.relacionados}, ${slug}::text)` })
        .where(sql`${slug}::text = any(${productos.relacionados})`);
    });
  },

  saveReps: async (r) => {
    const persona = (zonaId: number | null) => (p: RepPerson, orden: number) => ({ zonaId, nombre: p[0], puesto: p[1], usuario: p[2], telefono: p[3], orden });
    await db.transaction(async (tx) => {
      await tx.delete(representantes);
      await tx.delete(zonasRepresentacion);
      for (const [orden, z] of r.zonas.entries()) {
        const [fila] = await tx.insert(zonasRepresentacion).values({ zona: z.zone, estados: z.states, orden }).returning({ id: zonasRepresentacion.id });
        if (z.people.length) await tx.insert(representantes).values(z.people.map(persona(fila!.id)));
      }
      if (r.nacionales.length) await tx.insert(representantes).values(r.nacionales.map(persona(null)));
    });
  },
});
