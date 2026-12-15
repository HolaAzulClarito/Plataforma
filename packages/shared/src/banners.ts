/* Banners del inicio (decisión del 15/12/2026): imágenes a todo lo ancho que el equipo arma desde el administrador.
   - La imagen sale de la biblioteca: flyers de webinars, portadas de cursos o imágenes subidas para banners. Se guarda
     una referencia ("subida:<id>", "webinar:<slug>", "curso:<slug>"), no la URL: si el flyer cambia, el banner también.
   - Dos versiones: web (BANNER_MEDIDA, 12:5) y móvil (BANNER_MEDIDA_MOVIL, 4:5, en pantallas de hasta 640 px). La móvil
     es opcional: sin ella, el celular muestra la web con su encuadre.
   - Encuadre: todos los banners miden lo mismo en pantalla. Como las imágenes llegan de distintos tamaños, cada versión
     dice cómo acomodarla: completa (con fondo de color) o rellenando, con zoom y posición.
   GET    /api/banners                              (público) -> Banner[] (publicados, en su orden)
   GET    /api/admin/banners                        (admin)   -> Banner[]
   POST   /api/admin/banners                        (admin)   BannerGuardar -> 201 Banner
   PATCH  /api/admin/banners/:id                    (admin)   Partial<BannerGuardar> -> Banner
   DELETE /api/admin/banners/:id                    (admin)   -> 204 (la imagen se queda en la biblioteca)
   PUT    /api/admin/banners/orden                  (admin)   { ids } -> Banner[]
   GET    /api/admin/banners/biblioteca             (admin)   -> BannerImagen[]
   POST   /api/admin/banners/biblioteca             (admin)   BannerImagenAlta -> 201 BannerImagen
   DELETE /api/admin/banners/biblioteca/:id         (admin)   -> 204; 409 si algún banner la usa */

export type BannerAjuste = "completa" | "rellenar";
export type BannerOrigen = "subida" | "webinar" | "curso";

export interface BannerEncuadre {
  /* completa: se ve toda la imagen y el espacio sobrante toma el color de fondo. rellenar: cubre todo el banner. */
  ajuste: BannerAjuste;
  /* Punto de la imagen que queda al centro, en % (0 = izquierda/arriba, 100 = derecha/abajo). */
  x: number;
  y: number;
  /* Zoom en %, de 100 a 300. */
  zoom: number;
  /* Color de fondo (#rrggbb). */
  fondo: string;
}

export interface Banner {
  id: string;
  /* Texto alternativo: lo que dice el banner, para lectores de pantalla y buscadores. */
  titulo: string;
  /* A dónde lleva al hacer clic: ruta del sitio (/academia) o https://…; null = sin enlace. */
  enlace: string | null;
  imagenRef: string;
  /* URL de la imagen; null si su origen ya no existe (el banner no se muestra en el inicio). */
  imagen: string | null;
  /* Versión móvil (opcional), con su propio encuadre. */
  imagenMovilRef: string | null;
  imagenMovil: string | null;
  encuadre: BannerEncuadre;
  encuadreMovil: BannerEncuadre;
  orden: number;
  publicado: boolean;
}

export interface BannerGuardar {
  titulo: string;
  enlace?: string | null;
  publicado?: boolean;
  imagen: string;
  imagenMovil?: string | null;
  encuadre?: BannerEncuadre;
  encuadreMovil?: BannerEncuadre;
}

export interface BannerImagen {
  ref: string;
  origen: BannerOrigen;
  /* Solo las subidas tienen id (se pueden borrar). */
  id: string | null;
  nombre: string;
  url: string;
  ancho: number | null;
  alto: number | null;
  /* Banners que la usan. */
  enUso: number;
}

export interface BannerImagenAlta {
  nombre: string;
  imagen: string;
  ancho: number;
  alto: number;
}

export const BANNER_MAX_BYTES = 1_500_000;
export const BANNERS_MAX = 12;
/* Medida del banner en pantalla de escritorio (12:5) y de la versión para celular (4:5). */
export const BANNER_MEDIDA = { ancho: 1920, alto: 800 } as const;
export const BANNER_MEDIDA_MOVIL = { ancho: 1080, alto: 1350 } as const;
export const ENCUADRE_INICIAL: BannerEncuadre = { ajuste: "rellenar", x: 50, y: 50, zoom: 100, fondo: "#ffffff" };

export const REF_BANNER = /^(subida:[0-9a-f-]{36}|webinar:[a-z0-9-]{1,120}|curso:[a-z0-9-]{1,160})$/;
export const origenDeRef = (ref: string): BannerOrigen => ref.slice(0, ref.indexOf(":")) as BannerOrigen;

/* Ruta del sitio (/academia) o dirección https://. Nada de javascript:, //otro.sitio ni http://. */
export const esEnlaceBanner = (s: string): boolean => s.length <= 500 && (/^\/(?!\/)[^\s]*$/.test(s) || /^https:\/\/[^\s]+$/.test(s));

/* Variables CSS del encuadre de una versión ("d" = web, "m" = móvil). El inicio usa una sola <img> dentro de <picture> y la
   hoja de estilos toma las de "m" en celular cuando hay versión móvil. */
export const varsEncuadre = (v: "d" | "m", e: BannerEncuadre): Record<string, string> => {
  const s = estiloEncuadre(e);
  return {
    [`--bnr-fit-${v}`]: s.objectFit,
    [`--bnr-pos-${v}`]: s.objectPosition,
    [`--bnr-tr-${v}`]: s.transform ?? "none",
    [`--bnr-bg-${v}`]: e.fondo,
  };
};

/* Estilo de la imagen dentro del banner (object-fit + object-position + zoom desde ese mismo punto). */
export const estiloEncuadre = (e: BannerEncuadre) => ({
  objectFit: e.ajuste === "completa" ? ("contain" as const) : ("cover" as const),
  objectPosition: `${e.x}% ${e.y}%`,
  transform: e.zoom === 100 ? undefined : `scale(${e.zoom / 100})`,
  transformOrigin: `${e.x}% ${e.y}%`,
});
