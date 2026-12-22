export interface EscenarioQa {
  clave: string;
  correo: string;
  nombre: string;
  siglas: string;
  descripcion: string;
}

export interface AdminAuthQa {
  createUser(args: {
    email: string;
    password: string;
    email_confirm: boolean;
    app_metadata?: Record<string, unknown>;
  }): Promise<{ data: { user: { id: string } | null } | null; error: { code?: string; status?: number; message?: string } | null }>;
  updateUserById?(
    id: string,
    args: { password?: string; email_confirm?: boolean },
  ): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  listUsers?(args?: {
    page?: number;
    perPage?: number;
  }): Promise<{ data: { users: Array<{ id: string; email?: string | null }> } | null; error: unknown }>;
}

export declare const MARCAS: string[];
export declare const ESCENARIOS_QA: EscenarioQa[];
export declare function contarLecciones(modulos: unknown): number;
export declare function repositorioQa(
  ejecutar: (texto: string, params?: unknown[]) => Promise<Record<string, unknown>[]>,
): Record<string, (...args: unknown[]) => Promise<unknown>>;

export declare function prepararEscenarios(opts: {
  db: ReturnType<typeof repositorioQa>;
  admin: AdminAuthQa | null;
  marca?: string;
  cursoSlug?: string | null;
  password?: string | null;
  simular?: boolean;
  modo: "pruebas" | "produccion";
  ahora?: Date;
  escenarios?: EscenarioQa[];
}): Promise<{
  simular: boolean;
  marca: string;
  curso: string;
  tituloCurso: string;
  totalLecciones: number;
  leccionesParciales: number;
  webinar: string;
  diplomado: string | null;
  usuarios: Array<{ clave: string; correo: string; nombre: string; cuentaEstado?: string; constancias?: number; descripcion?: string }>;
}>;
