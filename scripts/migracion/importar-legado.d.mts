/* Tipos de importar-legado.mjs para las pruebas de apps/api (TypeScript). */
export declare const MARCAS: string[];
export declare const ARCHIVOS_CON_CORREO: string[];
export declare function revisarExportacion(carpeta: string, modo: string): Promise<void>;
export declare function importarLegado(o: { sql: unknown; carpeta: string; marca?: string; log?: (...a: unknown[]) => void }): Promise<number>;
export declare function sinRepetidas<T extends Record<string, unknown>>(filas: T[], llaves: string[]): T[];
