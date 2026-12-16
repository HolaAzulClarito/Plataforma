/* Perfil del médico: nivel académico y cédula profesional. Reglas confirmadas el 02/12/2026.
   Lo usan la API (alta y migración de cuentas) y la web (completar perfil, Etapa 2). Mismo criterio que
   supabase/migrations/20261202000200_perfiles_auth.sql. */

export const NIVELES_ACADEMICOS = ["medico_veterinario", "estudiante", "otro", "sin_dato"] as const;
export type NivelAcademico = (typeof NIVELES_ACADEMICOS)[number];

/* Variantes de texto que se reconocen, ya normalizadas (minúsculas, sin acentos, sin puntos, espacios simples).
   Exportación de WordPress (24/11/2026): campo "Nivel Académico" de campos_registro, con 6 valores: MVZ, PMVZ,
   Estudiante MVZ, Otro, Posgrado y EMVZ. Posgrado es médico titulado; PMVZ (pasante) y EMVZ aún no tienen título.
   Cambiar solo esta tabla; normalizarNivel no cambia. El texto original se guarda en perfiles.ocupacion_original. */
export const VARIANTES_NIVEL: Readonly<Record<Exclude<NivelAcademico, "otro" | "sin_dato">, readonly string[]>> = {
  medico_veterinario: ["mvz", "medico", "medico veterinario", "posgrado"],
  estudiante: ["estudiante", "estudiante mvz", "emvz", "pmvz"],
};

/* Claves de campos_registro (exportación de WordPress) con el nivel académico y la cédula profesional. */
export const CLAVE_NIVEL_WP = "Nivel Académico";
export const CLAVES_CEDULA_WP = ["Cédula Profesional", "Cédula profesional"] as const;

/* "  M.V.Z. " -> "mvz"; "Médico   Veterinario" -> "medico veterinario". */
export const normalizarTexto = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ")
    .trim();

export interface NivelNormalizado {
  nivel: NivelAcademico;
  /* Texto tal como llegó (sin espacios sobrantes), o null si venía vacío. Se guarda en perfiles.ocupacion_original. */
  ocupacionOriginal: string | null;
}

/* Vacío -> sin_dato (se pide al completar el perfil). Variante reconocida -> su nivel. Cualquier otro texto -> otro. */
export const normalizarNivel = (texto: string | null | undefined, variantes = VARIANTES_NIVEL): NivelNormalizado => {
  const original = (texto ?? "").replace(/\s+/g, " ").trim();
  if (!original) return { nivel: "sin_dato", ocupacionOriginal: null };
  const clave = normalizarTexto(original);
  for (const [nivel, lista] of Object.entries(variantes) as [NivelAcademico, readonly string[]][]) {
    if (lista.includes(clave)) return { nivel, ocupacionOriginal: original };
  }
  return { nivel: "otro", ocupacionOriginal: original };
};

/* Cédula profesional de la SEP: solo dígitos, hasta 8 (las más antiguas tienen menos). Solo valida el formato,
   no que exista en el registro de la SEP. */
export const CEDULA_RE = /^[0-9]{1,8}$/;

/* Quita espacios y guiones. Vacío -> null (opcional: puede estar en trámite). Formato inválido -> "invalida". */
/* Teléfono: se quitan espacios, guiones, puntos y paréntesis; queda solo dígitos con "+" opcional al inicio, de 10 a 15
   (10 en México; con lada internacional, hasta 15). Igual que el check de public.perfiles (20261231000000). */
export const TELEFONO_RE = /^\+?[0-9]{10,15}$/;

export const normalizarTelefono = (raw: string | null | undefined): string | null | "invalido" => {
  const s = (raw ?? "").replace(/[\s().-]/g, "");
  if (!s) return null;
  return TELEFONO_RE.test(s) ? s : "invalido";
};

export const normalizarCedula = (raw: string | null | undefined): string | null | "invalida" => {
  const s = (raw ?? "").replace(/[\s-]/g, "");
  if (!s) return null;
  return CEDULA_RE.test(s) ? s : "invalida";
};

/* Datos de contacto que le faltan al perfil (16/12/2026). La sesión los manda y el panel muestra un aviso para que la
   persona los actualice en Mi perfil. El teléfono sigue siendo opcional: el aviso solo lo pide, no bloquea nada. */
export const DATOS_PENDIENTES = ["nombre", "telefono"] as const;
export type DatoPendiente = (typeof DATOS_PENDIENTES)[number];

export const datosPendientes = (p: { nombre: string | null; telefono: string | null }): DatoPendiente[] => {
  const faltan: DatoPendiente[] = [];
  if (!p.nombre?.trim()) faltan.push("nombre");
  if (!p.telefono?.trim()) faltan.push("telefono");
  return faltan;
};
