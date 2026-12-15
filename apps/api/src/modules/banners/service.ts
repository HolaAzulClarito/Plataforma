/* Banners del inicio. Con sesión real y base de datos: Postgres + Storage (bucket "banners"). En demo (ADR-003): en
   memoria, con la imagen como data URL. La imagen se valida por su firma en ambos casos. */
import { randomUUID } from "node:crypto";
import { BANNERS_MAX, type Banner } from "@kiron/shared";
import { env, type Env } from "../../env";
import { badRequest, conflict, HttpError, notFound } from "../../lib/http";
import { db } from "../../store";
import { almacenBannersSupabase, leerImagenBanner, rutaBanner, type AlmacenBanners } from "./almacen";
import * as repo from "./repository";
import type { BannerAltaInput, BannerEdicionInput } from "./schemas";

type Marca = Env["MARCA"];

export interface OpcionesBanners {
  persistente?: () => boolean;
  marca?: Marca;
  /* Storage; en pruebas se inyecta uno en memoria. */
  almacen?: AlmacenBanners | null;
}

export const LIMITE_BANNERS = `Ya hay ${BANNERS_MAX} banners. Borra uno antes de subir otro.`;

const usarBase = (o: OpcionesBanners): boolean => o.persistente?.() ?? false;
const marcaDe = (o: OpcionesBanners): Marca => o.marca ?? env.MARCA;
const almacen = (o: OpcionesBanners): AlmacenBanners => {
  const a = o.almacen !== undefined ? o.almacen : almacenBannersSupabase();
  if (!a) throw new HttpError(503, "No se pudo guardar el banner. Intenta de nuevo en unos minutos.");
  return a;
};

const deFila = (f: repo.FilaBanner, a: AlmacenBanners): Banner => ({
  id: f.id,
  titulo: f.titulo,
  enlace: f.enlace,
  imagen: a.url(f.imagen_ruta),
  imagenMovil: f.imagen_movil_ruta ? a.url(f.imagen_movil_ruta) : null,
  ancho: f.ancho,
  alto: f.alto,
  orden: f.orden,
  publicado: f.publicado,
});

const ordenados = (): Banner[] => [...db().banners].sort((x, y) => x.orden - y.orden);

/* ---------- Lectura ---------- */

export async function bannersPublicos(o: OpcionesBanners): Promise<Banner[]> {
  if (!usarBase(o)) return ordenados().filter((b) => b.publicado);
  const a = almacen(o);
  return (await repo.listar(marcaDe(o), true)).map((f) => deFila(f, a));
}

export async function bannersAdmin(o: OpcionesBanners): Promise<Banner[]> {
  if (!usarBase(o)) return ordenados();
  const a = almacen(o);
  return (await repo.listar(marcaDe(o), false)).map((f) => deFila(f, a));
}

/* ---------- Escritura ---------- */

export async function crearBanner(b: BannerAltaInput, o: OpcionesBanners): Promise<Banner> {
  const img = leerImagenBanner(b.imagen);
  const movil = b.imagenMovil ? leerImagenBanner(b.imagenMovil) : null;
  if (!usarBase(o)) {
    const s = db();
    if (s.banners.length >= BANNERS_MAX) throw conflict(LIMITE_BANNERS);
    const nuevo: Banner = {
      id: randomUUID(),
      titulo: b.titulo,
      enlace: b.enlace ?? null,
      imagen: b.imagen,
      imagenMovil: movil ? b.imagenMovil! : null,
      ancho: b.ancho,
      alto: b.alto,
      orden: s.banners.reduce((m, x) => Math.max(m, x.orden + 1), 0),
      publicado: b.publicado ?? false,
    };
    s.banners.push(nuevo);
    return nuevo;
  }
  const marca = marcaDe(o);
  if ((await repo.listar(marca, false)).length >= BANNERS_MAX) throw conflict(LIMITE_BANNERS);
  const a = almacen(o);
  const ruta = rutaBanner(marca, img.tipo);
  const rutaMovil = movil ? rutaBanner(marca, movil.tipo) : null;
  await a.subir(ruta, img);
  try {
    if (movil && rutaMovil) await a.subir(rutaMovil, movil);
    const id = await repo.crear(marca, {
      titulo: b.titulo,
      enlace: b.enlace ?? null,
      imagen_ruta: ruta,
      imagen_movil_ruta: rutaMovil,
      ancho: b.ancho,
      alto: b.alto,
      publicado: b.publicado ?? false,
    });
    return deFila((await repo.porId(marca, id))!, a);
  } catch (e) {
    await a.borrar(ruta);
    if (rutaMovil) await a.borrar(rutaMovil);
    throw e;
  }
}

export async function editarBanner(id: string, b: BannerEdicionInput, o: OpcionesBanners): Promise<Banner> {
  const img = b.imagen ? leerImagenBanner(b.imagen) : null;
  const movil = b.imagenMovil ? leerImagenBanner(b.imagenMovil) : null;
  if (!usarBase(o)) {
    const actual = db().banners.find((x) => x.id === id);
    if (!actual) throw notFound("Banner no encontrado");
    if (b.titulo !== undefined) actual.titulo = b.titulo;
    if (b.enlace !== undefined) actual.enlace = b.enlace;
    if (b.publicado !== undefined) actual.publicado = b.publicado;
    if (img) Object.assign(actual, { imagen: b.imagen, ancho: b.ancho, alto: b.alto });
    if (b.imagenMovil !== undefined) actual.imagenMovil = movil ? b.imagenMovil : null;
    return actual;
  }
  const marca = marcaDe(o);
  const actual = await repo.porId(marca, id);
  if (!actual) throw notFound("Banner no encontrado");
  const a = almacen(o);
  const nuevas: string[] = [];
  const viejas: string[] = [];
  const fila = { ...actual };
  try {
    if (img) {
      fila.imagen_ruta = rutaBanner(marca, img.tipo);
      await a.subir(fila.imagen_ruta, img);
      nuevas.push(fila.imagen_ruta);
      viejas.push(actual.imagen_ruta);
      fila.ancho = b.ancho!;
      fila.alto = b.alto!;
    }
    if (b.imagenMovil !== undefined) {
      fila.imagen_movil_ruta = movil ? rutaBanner(marca, movil.tipo) : null;
      if (movil && fila.imagen_movil_ruta) {
        await a.subir(fila.imagen_movil_ruta, movil);
        nuevas.push(fila.imagen_movil_ruta);
      }
      if (actual.imagen_movil_ruta) viejas.push(actual.imagen_movil_ruta);
    }
    if (b.titulo !== undefined) fila.titulo = b.titulo;
    if (b.enlace !== undefined) fila.enlace = b.enlace;
    if (b.publicado !== undefined) fila.publicado = b.publicado;
    await repo.actualizar(marca, id, fila);
  } catch (e) {
    for (const r of nuevas) await a.borrar(r);
    throw e;
  }
  for (const r of viejas) await a.borrar(r);
  return deFila((await repo.porId(marca, id))!, a);
}

export async function borrarBanner(id: string, o: OpcionesBanners): Promise<void> {
  if (!usarBase(o)) {
    const s = db();
    const i = s.banners.findIndex((x) => x.id === id);
    if (i < 0) throw notFound("Banner no encontrado");
    s.banners.splice(i, 1);
    return;
  }
  const marca = marcaDe(o);
  const actual = await repo.porId(marca, id);
  if (!actual) throw notFound("Banner no encontrado");
  await repo.borrar(marca, id);
  const a = almacen(o);
  await a.borrar(actual.imagen_ruta);
  if (actual.imagen_movil_ruta) await a.borrar(actual.imagen_movil_ruta);
}

/* ids: todos los banners, en el orden nuevo. */
export async function ordenarBanners(ids: string[], o: OpcionesBanners): Promise<Banner[]> {
  const actuales = await bannersAdmin(o);
  const mismos = ids.length === actuales.length && new Set(ids).size === ids.length && actuales.every((b) => ids.includes(b.id));
  if (!mismos) throw badRequest("El orden debe incluir cada banner una sola vez");
  if (!usarBase(o)) {
    for (const b of db().banners) b.orden = ids.indexOf(b.id);
    return ordenados();
  }
  await repo.ordenar(marcaDe(o), ids);
  return bannersAdmin(o);
}
