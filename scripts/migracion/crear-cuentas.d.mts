/* Tipos de crear-cuentas.mjs para las pruebas de apps/api (TypeScript). */
export interface Pendiente {
  wp_id: number | string;
  email: string;
  campos_registro: unknown;
  cuenta_id: string | null;
  nombre?: string | null;
  apellidos?: string | null;
  con_actividad?: boolean;
}
export interface Repositorio {
  pendientes(marca: string, limite: number | null): Promise<Pendiente[]>;
  cuentaPorCorreo(email: string): Promise<string | null>;
  enlazar(marca: string, wpId: number | string, cuentaId: string): Promise<unknown>;
  altaPerfil(marca: string, wpId: number | string, nivel: string, ocupacion: string | null, cedula?: string | null): Promise<string>;
}
export interface AdminCrear {
  createUser(atributos: { email: string; email_confirm: boolean; app_metadata: Record<string, string> }): Promise<{
    data: { user: { id: string } | null } | null;
    error: { status?: number; code?: string; message?: string } | null;
  }>;
}
export interface Resultado {
  bots: number;
  creadas: number;
  enlazadas: number;
  perfiles: Record<string, number>;
  errores: number;
}
export declare const MARCAS: string[];
export declare const NIVEL_MIGRADO: "estudiante";
export declare const CONSULTAS: Record<"pendientes" | "cuentaPorCorreo" | "enlazar" | "altaPerfil", string>;
export declare const repositorio: (ejecutar: (texto: string, params: unknown[]) => Promise<Record<string, unknown>[]>) => Repositorio;
export declare function pareceBot(nombre: unknown, apellidos: unknown): boolean;
export declare function esRegistroDeBot(u: { nombre?: unknown; apellidos?: unknown; con_actividad?: boolean; email?: unknown }): boolean;
export declare function ocupacionDe(camposRegistro: unknown, clave: string | null): string | null;
export declare function cedulaDe(camposRegistro: unknown, claves?: readonly string[]): string | null;
export declare function crearCuentas(o: {
  db: Repositorio;
  admin: AdminCrear | null;
  marca?: string;
  limite?: number | null;
  simular?: boolean;
  modo: "pruebas" | "produccion";
  claveOcupacion?: string | null;
  incluirBots?: boolean;
  clavesCedula?: readonly string[];
  concurrencia?: number;
  log?: (...a: unknown[]) => void;
  logError?: (...a: unknown[]) => void;
  reintentos?: number;
  pausa?: number;
}): Promise<Resultado>;
