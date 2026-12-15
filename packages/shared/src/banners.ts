/* Banners del inicio (decisión del 15/12/2026): imágenes a todo lo ancho de la pantalla que el equipo sube desde el
   administrador (las manda el equipo de diseño en WebP). Reemplazan al carrusel de destacados mientras haya alguno
   publicado.
   GET    /api/banners                     (público) -> Banner[] (solo publicados, en su orden)
   GET    /api/admin/banners               (admin)   -> Banner[] (todos)
   POST   /api/admin/banners               (admin)   BannerAlta -> 201 Banner
   PATCH  /api/admin/banners/:id           (admin)   BannerEdicion -> Banner
   DELETE /api/admin/banners/:id           (admin)   -> 204
   PUT    /api/admin/banners/orden         (admin)   { ids } -> Banner[] */

export interface Banner {
  id: string;
  /* Texto alternativo: lo que dice el banner, para lectores de pantalla y buscadores. */
  titulo: string;
  /* A dónde lleva al hacer clic: ruta del sitio (/academia) o https://…; null = sin enlace. */
  enlace: string | null;
  /* URL pública de la imagen de escritorio. */
  imagen: string;
  /* Versión para celular (vertical), opcional. */
  imagenMovil: string | null;
  ancho: number;
  alto: number;
  orden: number;
  publicado: boolean;
}

export interface BannerAlta {
  titulo: string;
  enlace?: string | null;
  publicado?: boolean;
  /* Data URL WebP, JPG o PNG de hasta BANNER_MAX_BYTES. */
  imagen: string;
  ancho: number;
  alto: number;
  imagenMovil?: string | null;
}

/* imagen: undefined = se conserva. imagenMovil: undefined = se conserva; null = se quita. */
export interface BannerEdicion {
  titulo?: string;
  enlace?: string | null;
  publicado?: boolean;
  imagen?: string;
  ancho?: number;
  alto?: number;
  imagenMovil?: string | null;
}

export const BANNER_MAX_BYTES = 1_500_000;
export const BANNERS_MAX = 8;
/* Medidas recomendadas: escritorio 1920 × 640 (3:1) y celular 1080 × 1350 (4:5). */
export const BANNER_MEDIDA = { ancho: 1920, alto: 640 } as const;
export const BANNER_MEDIDA_MOVIL = { ancho: 1080, alto: 1350 } as const;

/* Ruta del sitio o enlace https. */
export const esEnlaceBanner = (s: string): boolean => s.length <= 500 && (/^\/(?!\/)[^\s]*$/.test(s) || /^https:\/\/[^\s]+$/.test(s));

/* true si la proporción se aleja más de 5 % de la recomendada (aviso, no error). */
export const proporcionDistinta = (ancho: number, alto: number, ref: { ancho: number; alto: number }): boolean =>
  Math.abs(ancho / alto / (ref.ancho / ref.alto) - 1) > 0.05;
