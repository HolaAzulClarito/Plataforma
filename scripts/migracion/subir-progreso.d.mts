/* Tipos de subir-progreso.mjs para las pruebas de apps/api (TypeScript). */
export declare const MAPA_CURSOS: Record<string, Array<{ wp: number; slug: string; tipo: "curso" | "diplomado" }>>;
export declare const WEBINARS_DE_PRUEBA: Record<string, number[]>;
export declare const SLUG_MAX: number;
export declare const recortarSlug: (s: unknown) => string;
export declare function cruzarWebinars(
  legado: Array<{ wp_id: number | string; slug: string | null; inicio: Date | string | null }>,
  plataforma: Array<{ id: string; slug: string; inicio: Date | string | null }>,
  deprueba?: number[],
): Array<{ wp_id: number; webinar_id: string }>;
export declare const CONSULTAS: Record<string, string>;
export declare function cursosDeLaPlataforma(ruta?: URL | string): Map<string, string>;
export interface ResultadoProgreso {
  conDiseno: number;
  disenosAsignados: number;
  webinarsCruzados: number;
  registros: number;
  registrosFuera: { sin_webinar: number; sin_cuenta: number };
  emitidas: number;
  migradasWebinar: number;
  migradasCursos: number;
  cursosSinCuenta: number;
}
export declare function subirProgreso(o: {
  ejecutar: (texto: string, params: unknown[]) => Promise<unknown>;
  marca?: string;
  ahora?: Date;
  titulos?: Map<string, string>;
  log?: (...a: unknown[]) => void;
}): Promise<ResultadoProgreso>;
