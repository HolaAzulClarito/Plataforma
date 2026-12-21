/* Banners del inicio y su biblioteca. Con sesión real y base de datos: Postgres + Storage (bucket "banners"). En demo
   (ADR-003): en memoria, con la imagen como data URL.
   La biblioteca junta tres orígenes: imágenes subidas para banners, flyers de webinars y portadas de cursos. Un banner
   guarda la referencia ("subida:<id>", "webinar:<slug>", "curso:<slug>") y la URL se resuelve al responder. */
import { randomUUID } from "node:crypto";
import {
  BANNERS_MAX,
  bannerVencido,
  bannerVenceSugerido,
  ENCUADRE_INICIAL,
  mxToIso,
  webinarDelBanner,
  type Banner,
  type BannerEncuadre,
  type BannerImagen,
} from "@kiron/shared";
import { env, type Env } from "../../env";
import { hoyIso } from "../../lib/clock";
import { badRequest, conflict, HttpError, notFound } from "../../lib/http";
import { db, type DemoBannerImagen } from "../../store";
import { allCourses } from "../cursos/service";
import { adminWebinars, listWebinars, type OpcionesWebinars } from "../webinars/service";
import { almacenBannersSupabase, leerImagenBanner, rutaBanner, type AlmacenBanners } from "./almacen";
import * as repo from "./repository";
import type { BannerEdicionInput, BannerGuardarInput, BannerImagenAltaInput } from "./schemas";

type Marca = Env["MARCA"];

export interface OpcionesBanners {
  persistente?: () => boolean;
  marca?: Marca;
  /* Storage; en pruebas se inyecta uno en memoria. */
  almacen?: AlmacenBanners | null;
  /* Para leer los flyers de los webinars. */
  webinars?: OpcionesWebinars;
}

export const LIMITE_BANNERS = `Ya hay ${BANNERS_MAX} banners. Borra uno antes de agregar otro.`;
export const IMAGEN_EN_USO = "Un banner usa esta imagen. Cámbiala o borra el banner antes de quitarla de la biblioteca.";
export const IMAGEN_NO_DISPONIBLE = "Esa imagen ya no está en la biblioteca. Elige otra.";

const usarBase = (o: OpcionesBanners): boolean => o.persistente?.() ?? false;
const marcaDe = (o: OpcionesBanners): Marca => o.marca ?? env.MARCA;
const almacen = (o: OpcionesBanners): AlmacenBanners => {
  const a = o.almacen !== undefined ? o.almacen : almacenBannersSupabase();
  if (!a) throw new HttpError(503, "No se pudo guardar la imagen. Intenta de nuevo en unos minutos.");
  return a;
};
const opWebinars = (o: OpcionesBanners): OpcionesWebinars => o.webinars ?? { asistenciaSimulada: !usarBase(o), persistente: o.persistente, marca: o.marca };

/* ---------- Biblioteca ---------- */

type Fuente = Omit<BannerImagen, "enUso">;

const deSubida = (i: { id: string; nombre: string; ancho: number; alto: number }, url: string): Fuente => ({
  ref: `subida:${i.id}`,
  origen: "subida",
  id: i.id,
  nombre: i.nombre,
  url,
  ancho: i.ancho,
  alto: i.alto,
});

async function fuentes(o: OpcionesBanners): Promise<Fuente[]> {
  const subidas: Fuente[] = usarBase(o)
    ? await (async () => {
        const a = almacen(o);
        return (await repo.imagenes(marcaDe(o))).map((i) => deSubida(i, a.url(i.ruta)));
      })()
    : db().bannerImagenes.map((i) => deSubida(i, i.url));
  const ow = opWebinars(o);
  const vistos = new Set<string>();
  const webinars: Fuente[] = [];
  for (const w of [...(await adminWebinars(ow)).nuevos, ...(await listWebinars(ow))]) {
    if (!w.flyer || vistos.has(w.slug)) continue;
    vistos.add(w.slug);
    webinars.push({ ref: `webinar:${w.slug}`, origen: "webinar", id: null, nombre: w.titulo, url: w.flyer, ancho: null, alto: null });
  }
  const cursos: Fuente[] = allCourses()
    .filter((r) => r.estado !== "papelera" && !!r.course.img)
    .map((r) => ({ ref: `curso:${r.course.slug}`, origen: "curso", id: null, nombre: r.course.title, url: r.course.img!, ancho: null, alto: null }));
  return [...subidas, ...webinars, ...cursos];
}

async function filasBanners(o: OpcionesBanners, soloPublicados: boolean): Promise<repo.FilaBanner[]> {
  if (usarBase(o)) return repo.listar(marcaDe(o), soloPublicados);
  return [...db().banners].filter((b) => !soloPublicados || b.publicado).sort((x, y) => x.orden - y.orden);
}

export async function biblioteca(o: OpcionesBanners): Promise<BannerImagen[]> {
  const usados = await filasBanners(o, false);
  const uso = (ref: string) => usados.filter((b) => b.imagen === ref || b.imagen_movil === ref).length;
  return (await fuentes(o)).map((f) => ({ ...f, enUso: uso(f.ref) }));
}

export async function subirImagen(b: BannerImagenAltaInput, o: OpcionesBanners): Promise<BannerImagen> {
  const img = leerImagenBanner(b.imagen);
  if (!usarBase(o)) {
    const nueva: DemoBannerImagen = { id: randomUUID(), nombre: b.nombre, url: b.imagen, ancho: b.ancho, alto: b.alto };
    db().bannerImagenes.unshift(nueva);
    return { ...deSubida(nueva, nueva.url), enUso: 0 };
  }
  const marca = marcaDe(o);
  const a = almacen(o);
  const ruta = rutaBanner(marca, img.tipo);
  await a.subir(ruta, img);
  try {
    const id = await repo.crearImagen(marca, { nombre: b.nombre, ruta, ancho: b.ancho, alto: b.alto });
    return { ...deSubida({ id, nombre: b.nombre, ancho: b.ancho, alto: b.alto }, a.url(ruta)), enUso: 0 };
  } catch (e) {
    await a.borrar(ruta);
    throw e;
  }
}

export async function borrarImagen(id: string, o: OpcionesBanners): Promise<void> {
  const ref = `subida:${id}`;
  if ((await filasBanners(o, false)).some((b) => b.imagen === ref || b.imagen_movil === ref)) throw conflict(IMAGEN_EN_USO);
  if (!usarBase(o)) {
    const s = db();
    const i = s.bannerImagenes.findIndex((x) => x.id === id);
    if (i < 0) throw notFound("Imagen no encontrada");
    s.bannerImagenes.splice(i, 1);
    return;
  }
  const marca = marcaDe(o);
  const actual = await repo.imagenPorId(marca, id);
  if (!actual) throw notFound("Imagen no encontrada");
  await repo.borrarImagen(marca, id);
  await almacen(o).borrar(actual.ruta);
}

/* ---------- Banners ---------- */

const encuadreDe = (f: repo.FilaBanner): BannerEncuadre => ({ ajuste: f.ajuste, x: f.pos_x, y: f.pos_y, zoom: f.zoom, fondo: f.fondo });
const encuadreMovilDe = (f: repo.FilaBanner): BannerEncuadre => ({ ajuste: f.movil_ajuste, x: f.movil_pos_x, y: f.movil_pos_y, zoom: f.movil_zoom, fondo: f.movil_fondo });

const aBanner = (f: repo.FilaBanner, urls: Map<string, string>, hoy: string = hoyIso()): Banner => ({
  id: f.id,
  titulo: f.titulo,
  enlace: f.enlace,
  imagenRef: f.imagen,
  imagen: urls.get(f.imagen) ?? null,
  imagenMovilRef: f.imagen_movil,
  imagenMovil: f.imagen_movil ? (urls.get(f.imagen_movil) ?? null) : null,
  encuadre: encuadreDe(f),
  encuadreMovil: encuadreMovilDe(f),
  orden: f.orden,
  publicado: f.publicado,
  vence: f.vence ?? null,
  vencido: bannerVencido(f.vence ?? null, hoy),
});

const mapaUrls = async (o: OpcionesBanners) => new Map((await fuentes(o)).map((f) => [f.ref, f.url]));

/* Solo los publicados, sin vencer (K-25), cuya imagen sigue existiendo. */
export async function bannersPublicos(o: OpcionesBanners): Promise<Banner[]> {
  const hoy = hoyIso();
  const filas = (await filasBanners(o, true)).filter((f) => !bannerVencido(f.vence ?? null, hoy));
  if (!filas.length) return [];
  const urls = await mapaUrls(o);
  return filas.map((f) => aBanner(f, urls, hoy)).filter((b) => b.imagen);
}

/* Caducidad sugerida (K-25): si el banner lleva a un webinar (o usa su flyer), el día siguiente al webinar; si no, a los
   6 meses. Si el webinar no se encuentra, también 6 meses. */
async function venceSugerido(enlace: string | null, imagen: string, o: OpcionesBanners): Promise<string> {
  const slug = webinarDelBanner(enlace, imagen);
  let fecha: string | null = null;
  if (slug) {
    const ow = opWebinars(o);
    const w = [...(await adminWebinars(ow)).nuevos, ...(await listWebinars(ow))].find((x) => x.slug === slug);
    fecha = w?.fecha ? mxToIso(w.fecha) || null : null;
  }
  return bannerVenceSugerido(hoyIso(), fecha);
}

export async function bannersAdmin(o: OpcionesBanners): Promise<Banner[]> {
  const urls = await mapaUrls(o);
  return (await filasBanners(o, false)).map((f) => aBanner(f, urls));
}

async function validarRefs(o: OpcionesBanners, ...refs: (string | null | undefined)[]): Promise<void> {
  const pedidas = refs.filter((r): r is string => !!r);
  if (!pedidas.length) return;
  const urls = await mapaUrls(o);
  if (pedidas.some((r) => !urls.has(r))) throw badRequest(IMAGEN_NO_DISPONIBLE);
}

const datos = (b: BannerGuardarInput): repo.DatosBanner => {
  const e = b.encuadre ?? ENCUADRE_INICIAL;
  const m = b.encuadreMovil ?? ENCUADRE_INICIAL;
  return {
    titulo: b.titulo,
    enlace: b.enlace ?? null,
    imagen: b.imagen,
    imagen_movil: b.imagenMovil ?? null,
    ajuste: e.ajuste,
    pos_x: e.x,
    pos_y: e.y,
    zoom: e.zoom,
    fondo: e.fondo,
    movil_ajuste: m.ajuste,
    movil_pos_x: m.x,
    movil_pos_y: m.y,
    movil_zoom: m.zoom,
    movil_fondo: m.fondo,
    publicado: b.publicado ?? false,
    vence: b.vence ?? null,
  };
};

async function uno(o: OpcionesBanners, id: string): Promise<Banner> {
  const b = (await bannersAdmin(o)).find((x) => x.id === id);
  if (!b) throw notFound("Banner no encontrado");
  return b;
}

export async function crearBanner(b: BannerGuardarInput, o: OpcionesBanners): Promise<Banner> {
  await validarRefs(o, b.imagen, b.imagenMovil);
  const d = datos({ ...b, vence: b.vence !== undefined ? b.vence : await venceSugerido(b.enlace ?? null, b.imagen, o) });
  if (!usarBase(o)) {
    const s = db();
    if (s.banners.length >= BANNERS_MAX) throw conflict(LIMITE_BANNERS);
    const id = randomUUID();
    s.banners.push({ ...d, id, orden: s.banners.reduce((m, x) => Math.max(m, x.orden + 1), 0) });
    return uno(o, id);
  }
  const marca = marcaDe(o);
  if ((await repo.listar(marca, false)).length >= BANNERS_MAX) throw conflict(LIMITE_BANNERS);
  return uno(o, await repo.crear(marca, d));
}

export async function editarBanner(id: string, b: BannerEdicionInput, o: OpcionesBanners): Promise<Banner> {
  const actual = usarBase(o) ? await repo.porId(marcaDe(o), id) : (db().banners.find((x) => x.id === id) ?? null);
  if (!actual) throw notFound("Banner no encontrado");
  await validarRefs(o, b.imagen, b.imagenMovil);
  const d = datos({
    titulo: b.titulo ?? actual.titulo,
    enlace: b.enlace !== undefined ? b.enlace : actual.enlace,
    publicado: b.publicado ?? actual.publicado,
    imagen: b.imagen ?? actual.imagen,
    imagenMovil: b.imagenMovil !== undefined ? b.imagenMovil : actual.imagen_movil,
    encuadre: b.encuadre ?? encuadreDe(actual),
    encuadreMovil: b.encuadreMovil ?? encuadreMovilDe(actual),
    vence: b.vence !== undefined ? b.vence : (actual.vence ?? null),
  });
  if (usarBase(o)) await repo.actualizar(marcaDe(o), id, d);
  else Object.assign(actual, d);
  return uno(o, id);
}

/* La imagen se queda en la biblioteca. */
export async function borrarBanner(id: string, o: OpcionesBanners): Promise<void> {
  if (!usarBase(o)) {
    const s = db();
    const i = s.banners.findIndex((x) => x.id === id);
    if (i < 0) throw notFound("Banner no encontrado");
    s.banners.splice(i, 1);
    return;
  }
  const marca = marcaDe(o);
  if (!(await repo.porId(marca, id))) throw notFound("Banner no encontrado");
  await repo.borrar(marca, id);
}

/* ids: todos los banners, en el orden nuevo. */
export async function ordenarBanners(ids: string[], o: OpcionesBanners): Promise<Banner[]> {
  const actuales = await filasBanners(o, false);
  const mismos = ids.length === actuales.length && new Set(ids).size === ids.length && actuales.every((b) => ids.includes(b.id));
  if (!mismos) throw badRequest("El orden debe incluir cada banner una sola vez");
  if (usarBase(o)) await repo.ordenar(marcaDe(o), ids);
  else for (const b of db().banners) b.orden = ids.indexOf(b.id);
  return bannersAdmin(o);
}

