/* Perfil del médico: nivel académico y cédula profesional. Reglas confirmadas el 02/12/2026.
   Lo usan la API (alta y migración de cuentas) y la web (completar perfil, Etapa 2). Mismo criterio que
   supabase/migrations/20261202000200_perfiles_auth.sql. */

export const NIVELES_ACADEMICOS = ["medico_veterinario", "estudiante", "otro", "sin_dato"] as const;
export type NivelAcademico = (typeof NIVELES_ACADEMICOS)[number];

/* Variantes de texto que se reconocen, ya normalizadas (minúsculas, sin acentos, sin puntos, espacios simples).
   PROVISIONAL: se ajusta cuando se confirme la columna exacta de la exportación de WordPress y su listado de
   variantes. Cambiar solo esta tabla; normalizarNivel no cambia. */
export const VARIANTES_NIVEL: Readonly<Record<Exclude<NivelAcademico, "otro" | "sin_dato">, readonly string[]>> = {
  medico_veterinario: ["mvz", "medico", "medico veterinario"],
  estudiante: ["estudiante"],
};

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
export const normalizarCedula = (raw: string | null | undefined): string | null | "invalida" => {
  const s = (raw ?? "").replace(/[\s-]/g, "");
  if (!s) return null;
  return CEDULA_RE.test(s) ? s : "invalida";
};
