/* Nombre del titular en la constancia (decisión del 10/12/2026). Lo usan la API (texto) y el front (tamaño al dibujarlo). */
import type { CertificateKind, CertVar } from "./types";

/* Grados al inicio del nombre: la constancia lleva solo el nombre (misma lista que la verificación pública). */
const GRADO = /^(MVZ|Dra?\.|M\. en C\.|Esp\.)\s+/i;
/* Partículas que van en minúsculas dentro de un nombre: "María de la Luz", "Juan del Valle". */
const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y", "e", "da", "van", "von"]);
const LOCALE = "es-MX";

const capitalizar = (palabra: string): string => palabra.replace(/(^|[-'’])(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase(LOCALE));

/* Texto del nombre en la constancia:
   - sin grado al inicio (MVZ, Dr., Dra., M. en C., Esp.) ni espacios de más;
   - si viene todo en mayúsculas o todo en minúsculas (como se capturó en WordPress), en formato de nombre propio:
     "MARIA DE LA LUZ PEREZ" -> "Maria de la Luz Perez". Si ya trae mayúsculas y minúsculas, se respeta tal cual. */
export function nombreParaConstancia(nombre: string): string {
  const n = nombre.replace(/\s+/g, " ").trim().replace(GRADO, "").trim();
  const letras = n.replace(/[^\p{L}]/gu, "");
  if (!letras || (letras !== letras.toLocaleUpperCase(LOCALE) && letras !== letras.toLocaleLowerCase(LOCALE))) return n;
  return n
    .toLocaleLowerCase(LOCALE)
    .split(" ")
    .map((p, i) => (i > 0 && PARTICULAS.has(p) ? p : capitalizar(p)))
    .join(" ");
}

/* Ancho medio de un carácter de la letra de la constancia (Montserrat), en em. Un poco holgado para no salirse. */
export const ANCHO_CARACTER = { normal: 0.58, negrita: 0.64 } as const;
/* El nombre se achica hasta la mitad de su tamaño; más chico ya no se lee impreso. */
export const ESCALA_MINIMA_NOMBRE = 0.5;
/* Las posiciones y tamaños de la constancia están en unidades de una hoja de 880 de ancho (lienzo del builder de Tutor). */
export const HOJA_UNIDADES = 880;

/* Un nombre corto no crece más que uno completo de este largo (16/12/2026): el espacio se acomoda con un nombre de ejemplo
   largo y, sin este tope, "Ana Ruiz" salía al tamaño máximo, mucho más grande que lo que se vio al diseñar. */
export const NOMBRE_REFERENCIA_CARACTERES = 22;

/* Tamaño de letra del nombre para que quepa en el ancho de su espacio (v.w, % de la hoja). Sin ancho definido, el del
   diseño. En WordPress los nombres largos se cortaban; aquí se achican en vez de salirse. Los cortos se dibujan como uno
   de NOMBRE_REFERENCIA_CARACTERES. */
export function tamNombre(nombre: string, v: Pick<CertVar, "size" | "w" | "peso">): number {
  if (!v.w || !nombre) return v.size;
  const caja = (v.w / 100) * HOJA_UNIDADES;
  const porCaracter = (v.peso ?? 700) >= 600 ? ANCHO_CARACTER.negrita : ANCHO_CARACTER.normal;
  const cabe = caja / (Math.max(nombre.length, NOMBRE_REFERENCIA_CARACTERES) * porCaracter);
  if (cabe >= v.size) return v.size;
  return Math.max(Math.round(v.size * ESCALA_MINIMA_NOMBRE * 10) / 10, Math.floor(cabe * 10) / 10);
}

/* ---------- Administración de constancias (decisión del 10/12/2026) ----------
   Sección "Constancias" del administrador, separada en cursos y diplomados, y webinars. Las constancias solo se emiten
   por las reglas (registro a un webinar concluido, curso aprobado): el administrador las consulta y maneja los diseños,
   no las emite ni las revoca a mano. */
export type GrupoConstancias = "cursos" | "webinars";
export type TipoDiseno = "curso" | "webinar";
export const GRUPOS_CONSTANCIAS: readonly GrupoConstancias[] = ["cursos", "webinars"];
export const tipoDisenoDe = (g: GrupoConstancias): TipoDiseno => (g === "webinars" ? "webinar" : "curso");
export const CONSTANCIAS_POR_PAGINA = 50;
/* Imagen de un diseño: lo que acepta el bucket "constancias" (20261223000000). */
export const DISENO_MAX_BYTES = 1024 * 1024;

export interface ConstanciaAdminFila {
  folio: string;
  tipo: CertificateKind;
  ref: string;
  titulo: string;
  /* DD/MM/AAAA */
  fecha: string;
  /* null = sin nombre en el perfil o titular anonimizado (H-024). */
  nombre: string | null;
  correo: string | null;
  /* Clave del diseño; null = diseño por defecto. */
  diseno: string | null;
}

export interface ConstanciasAdminPagina {
  filas: ConstanciaAdminFila[];
  total: number;
  pagina: number;
  porPagina: number;
  /* true = datos de ejemplo (modo demo). */
  demo: boolean;
}

/* Un curso o webinar al que se le puede asignar un diseño, con sus constancias emitidas. */
export interface OpcionConstancia {
  ref: string;
  titulo: string;
  emitidas: number;
  /* Diseño asignado para las constancias nuevas; null = diseño por defecto. */
  diseno: string | null;
  /* Plantilla vertical del curso o webinar (opcional, 10/12/2026); null o ausente = solo horizontal. */
  vertical?: string | null;
}

/* Espacio del nombre: centro (x, y) y ancho en % de la imagen; tamaño en unidades de la hoja de 880 (HOJA_UNIDADES). */
export interface CajaNombre {
  x: number;
  y: number;
  w: number;
  tam: number;
  peso: number;
  color: string;
}

export const CAJA_NOMBRE_INICIAL: CajaNombre = { x: 50, y: 38, w: 70, tam: 63, peso: 700, color: "#8cc802" };

export interface DisenoConstancia {
  clave: string;
  nombre: string;
  tipo: TipoDiseno;
  /* URL pública de la imagen; null = sin imagen (diseño por defecto del demo). */
  imagen: string | null;
  /* Ancho / alto de la imagen. */
  aspecto: number;
  caja: CajaNombre;
  /* Cursos o webinars que lo tienen asignado o que tienen constancias emitidas con él. */
  usos: OpcionConstancia[];
  emitidas: number;
}

export interface DisenoAlta {
  nombre: string;
  /* Data URL JPG, PNG o WebP de hasta DISENO_MAX_BYTES. */
  imagen: string;
  ancho: number;
  alto: number;
}

export interface DisenoEdicion {
  nombre?: string;
  caja?: Partial<CajaNombre>;
}

/* ---------- Constancia de cada curso o webinar (decisión del 10/12/2026) ----------
   Cada curso o webinar tiene dos versiones de su constancia: la horizontal, que es la de siempre (se emite con ella), y
   una vertical opcional que el médico puede elegir al descargar. Cada una con su plantilla y su espacio del nombre. */
export type OrientacionDiseno = "horizontal" | "vertical";
export const ORIENTACIONES: readonly OrientacionDiseno[] = ["horizontal", "vertical"];
/* Una imagen cuadrada cuenta como horizontal. */
export const orientacionDe = (ancho: number, alto: number): OrientacionDiseno => (ancho >= alto ? "horizontal" : "vertical");
/* Orientación de un diseño ya guardado, por la proporción de su imagen. */
export const orientacionDeDiseno = (d: Pick<DisenoConstancia, "aspecto">): OrientacionDiseno => (d.aspecto >= 1 ? "horizontal" : "vertical");
export const grupoDeTipo = (tipo: CertificateKind): GrupoConstancias => (tipo === "webinar" ? "webinars" : "cursos");

export interface ConstanciaDeRef {
  grupo: GrupoConstancias;
  ref: string;
  titulo: string;
  /* Constancias emitidas del curso o webinar. */
  emitidas: number;
  /* Cada plantilla va en la pestaña de su orientación real (16/12/2026): la de los webinars migrados es vertical.
     horizontal null = sin plantilla horizontal (si además es la de por defecto, se usa el diseño por defecto de Kirón). */
  horizontal: DisenoConstancia | null;
  /* null = sin versión vertical. */
  vertical: DisenoConstancia | null;
  /* Orientación de la plantilla con la que se emiten las constancias (columna plantilla_constancia). */
  porDefecto: OrientacionDiseno;
  /* Solo al cambiar la plantilla horizontal: constancias ya emitidas que tomaron la nueva (decisión del 11/12/2026). */
  actualizadas?: number;
}

/* Plantilla nueva de un curso o webinar: el nombre del diseño lo pone la API (título y orientación). */
export type DisenoRefAlta = Omit<DisenoAlta, "nombre">;

export interface DisenoUsosRespuesta {
  diseno: DisenoConstancia;
  /* Constancias ya emitidas sin diseño que tomaron este. */
  actualizadas: number;
}
