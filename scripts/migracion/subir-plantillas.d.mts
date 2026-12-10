/* Tipos de subir-plantillas.mjs para las pruebas de apps/api (TypeScript). */
export declare const BUCKET: string;
export declare const MANIFIESTO: URL;
export declare const colorHex: (c: unknown) => string;
export interface FilaPlantilla {
  marca: string;
  clave: string;
  nombre: string;
  tipo: "curso" | "webinar";
  imagen_ruta: string;
  ancho: number;
  alto: number;
  nombre_x: number;
  nombre_y: number;
  nombre_ancho: number;
  nombre_tam: number;
  nombre_peso: number;
  nombre_color: string;
}
export declare function revisarManifiesto(manifiesto: unknown[], marca?: string): { filas: FilaPlantilla[]; errores: string[] };
export declare const UPSERT: string;
export declare const parametros: (f: FilaPlantilla) => unknown[];
export declare function subirPlantillas(o: {
  filas: FilaPlantilla[];
  ejecutar: (texto: string, params: unknown[]) => Promise<unknown>;
  subir: ((ruta: string, bytes: Uint8Array) => Promise<void>) | null;
  leer: (ruta: string) => Uint8Array;
  log?: (...a: unknown[]) => void;
  logError?: (...a: unknown[]) => void;
}): Promise<{ ok: number; errores: number }>;
