/* Nombre del titular en la constancia (decisión del 10/12/2026). Lo usan la API (texto) y el front (tamaño al dibujarlo). */
import type { CertVar } from "./types";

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

/* Tamaño de letra del nombre para que quepa en el ancho de su espacio (v.w, % de la hoja). Sin ancho definido, el del
   diseño. En WordPress los nombres largos se cortaban; aquí se achican en vez de salirse. */
export function tamNombre(nombre: string, v: Pick<CertVar, "size" | "w" | "peso">): number {
  if (!v.w || !nombre) return v.size;
  const caja = (v.w / 100) * HOJA_UNIDADES;
  const porCaracter = (v.peso ?? 700) >= 600 ? ANCHO_CARACTER.negrita : ANCHO_CARACTER.normal;
  const cabe = caja / (nombre.length * porCaracter);
  if (cabe >= v.size) return v.size;
  return Math.max(Math.round(v.size * ESCALA_MINIMA_NOMBRE * 10) / 10, Math.floor(cabe * 10) / 10);
}
