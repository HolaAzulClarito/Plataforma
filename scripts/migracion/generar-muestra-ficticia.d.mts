/* Tipos de generar-muestra-ficticia.mjs para las pruebas de apps/api (TypeScript). */
export interface CasoMuestra {
  wp_id: number;
  email: string;
  caso: string;
  resultado_esperado: "migrada" | "fuera_de_politica" | "no_coincide" | "sin_legado";
}
export declare const RAIZ_REPO: string;
export declare const MARCA_MUESTRA: string;
export declare const ARCHIVO_CONTRASENAS: string;
export declare const MIN_USUARIOS: number;
export declare const CASOS: Array<{ caso: string; formato: string | null; resultado: string }>;
export declare function hashPhpass(password: string, salt?: string, log2?: number): string;
export declare const hashBcrypt: (password: string, costo?: number) => string;
export declare const hashWpBcrypt: (password: string, costo?: number) => string;
export declare const hashMd5: (password: string) => string;
export declare const contrasenaAleatoria: (n?: number) => string;
export declare function validarDestino(destino: string | undefined): string;
export declare function generarMuestra(o: { destino: string; usuarios?: number | string }): { destino: string; usuarios: number; casos: CasoMuestra[]; passwords: number };
