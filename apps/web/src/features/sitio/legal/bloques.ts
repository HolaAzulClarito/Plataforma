/* Convierte los textos legales de Kirón (.txt, tal como los entregó el cliente el 17/12/2026) en bloques para la página.
   El texto no se edita aquí: para actualizarlo se reemplaza el .txt. */
export interface BloqueLegal {
  tipo: "h2" | "h3" | "p";
  /* Término al inicio del párrafo ("Datos de la cuenta:"), que va en negritas. */
  termino?: string;
  texto: string;
}

/* Títulos sin numeración del aviso de privacidad. */
const TITULOS = new Set([
  "Política de la propiedad intelectual",
  "Denuncia de infracciones de copyright de terceros",
  "Cómo presentar una denuncia",
  "Contranotificación",
  "Denuncia de infracciones de marca comercial de terceros",
  "Información de contacto del Agente designado",
]);

export const bloquesLegales = (txt: string): BloqueLegal[] =>
  txt
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((l): BloqueLegal => {
      if (l.length < 100 && /^\d+\.\d+ /.test(l)) return { tipo: "h3", texto: l };
      if (l.length < 100 && /^\d+\. ?\D/.test(l)) return { tipo: "h2", texto: l.replace(/^(\d+\.) ?/, "$1 ") };
      if (TITULOS.has(l)) return { tipo: "h2", texto: l };
      const m = /^([A-ZÁÉÍÓÚ][^.:;,]{2,60}:) (.{30,})$/.exec(l);
      return m ? { tipo: "p", termino: m[1], texto: m[2]! } : { tipo: "p", texto: l };
    });
