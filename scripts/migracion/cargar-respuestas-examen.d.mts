import type { AnswerDetail } from "@kiron/shared";

export interface MapaPreguntaWp {
  id: number;
  titulo: string;
  respuestas: Map<string, { texto: string; correcta: boolean }>;
  correctas: string[];
}

export function construirMapaPreguntas(cursosJson: unknown[]): Map<string, MapaPreguntaWp>;
export function parsearElegidas(raw: unknown): string[];
export function construirDetalleIntento(filasResp: Array<Record<string, unknown>>, mapaPreguntas: Map<string, MapaPreguntaWp>): AnswerDetail[];
export function planearActualizaciones(input: {
  cursosJson: unknown[];
  usuariosCsv: Array<Record<string, unknown>>;
  intentosCsv: Array<Record<string, unknown>>;
  respuestasCsv: Array<Record<string, unknown>>;
  usuariosDb: Array<{ cuenta_id: string; correo: string }>;
  cursosDb: Array<{ wp_id: string; slug: string }>;
  registrosIntentos: Array<{ clave: string; cuenta_id: string; datos: Record<string, unknown>; crudo: string }>;
  sobrescribir?: boolean;
}): {
  cambios: Array<{ clave: string; crudo: string; datos: Record<string, unknown> }>;
  stats: {
    intentosCerradosWp: number;
    actualizados: number;
    respuestasCargadas: number;
    yaConDetalle: number;
    nativosSinTocar: number;
    sinRespuestasEnCsv: number;
    sinCuentaOCurso: number;
    sinIntentoEnBd: number;
  };
};
