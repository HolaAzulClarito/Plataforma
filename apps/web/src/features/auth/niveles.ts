/* Etiquetas del nivel académico: las usan Mi perfil y el registro (mismas opciones que NIVELES_ELEGIBLES). */
import type { NIVELES_ELEGIBLES } from "@kiron/shared";

export const ETIQUETA_NIVEL: Readonly<Record<(typeof NIVELES_ELEGIBLES)[number], string>> = {
  medico_veterinario: "Médico veterinario",
  estudiante: "Estudiante",
  otro: "Otro",
};
