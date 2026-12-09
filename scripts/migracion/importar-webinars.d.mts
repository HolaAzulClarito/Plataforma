/* Tipos de importar-webinars.mjs para las pruebas de la API (TypeScript). */
export type FilaRevision = Record<string, string>;
export type Consulta = (texto: string, params: unknown[]) => Promise<readonly Record<string, unknown>[]>;
export type Subir = (ruta: string, bytes: Buffer, mime: string) => Promise<void>;

export declare const FLYER_MAX: number;
export declare const DURACION: number;
export declare const UMBRAL: number;
export declare const COLUMNAS: string[];
export declare const FECHA_DUDOSA: Set<string>;
export declare const FECHA_CORREGIDA: Record<string, string>;
export declare const CRUCES_MANUALES: Record<string, string>;

export declare function normalizar(s: string): string;
export declare function decodificar(s: string): string;
export declare function htmlATexto(html: string): string[];
export declare function corregirTitulo(t: string): string;
export declare function limpiarDescripcion(lineas: string[]): string;
export declare function ponenteDe(lineas: string[]): string;
export declare function separarPonente(texto: string): { grado: string; nombre: string };
export declare function slugDe(s: string): string;
export declare function youtubeIdDe(url: string): string;
export declare function inicioDeFechaMx(s: string): string;
export declare function fechaMx(iso: string): string;
export declare function aCsv(filas: FilaRevision[]): string;
export declare function buscarEnExport(
  titulo: string,
  exportFilas: Record<string, string>[],
): { fila: Record<string, string> | null; cruce: string };
export declare function preparar(o: { anteriores?: string; proximos?: string; exportDir: string; salida: string }): {
  archivo: string;
  filas: FilaRevision[];
  omitidas: string[];
};
export declare function validarFila(f: FilaRevision): string[];
export declare function cargar(o: {
  filas: FilaRevision[];
  consulta: Consulta;
  subir: Subir;
  marca?: string;
  actualizar?: boolean;
  log?: (m: string) => void;
}): Promise<{ nuevos: number; actualizados: number; existentes: number }>;
export declare function gradoEnOtroWebinar(nombre: string, filas: Record<string, string>[]): string;
