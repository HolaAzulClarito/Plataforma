/* Tipos de guarda.mjs para las pruebas de apps/api (TypeScript). */
export declare const REF_PRUEBAS: string;
export declare const SUFIJO_PRUEBAS: string;
export declare class GuardaError extends Error {}
export declare function refDeSupabaseUrl(url: string): string | null;
export declare function refDeDatabaseUrl(url: string): string | null;
export declare function verificarProyecto(o: { databaseUrl?: string; supabaseUrl?: string | null; produccion?: string | null }): { modo: "pruebas" | "produccion"; ref: string };
export declare const esCorreoDePrueba: (correo: unknown) => boolean;
export declare function verificarCorreos(correos: Iterable<string | null | undefined>, modo: string, origen?: string): void;
export declare const opcion: (args: string[], nombre: string) => string | null;
