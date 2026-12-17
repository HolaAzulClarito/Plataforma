/* Reporte de aprobados en PDF: contenido, paginado y caso sin aprobados. Solo datos ficticios. */
import { describe, expect, it } from "vitest";
import type { ReporteAprobados } from "@kiron/shared";
import { crearReportePdf } from "./reportePdf";

const t = (s: string) => s;
const reporte = (n: number): ReporteAprobados => ({
  generado: "17/12/2026",
  curso: null,
  inscritos: n + 5,
  aprobados: n,
  promedio: n ? 8.9 : null,
  porCurso: [{ slug: "oftalmologia", titulo: "Oftalmología y otitis", inscritos: n + 5, aprobados: n, promedio: n ? 8.9 : null }],
  alumnos: Array.from({ length: n }, (_, i) => ({
    nombre: `MVZ Persona Ficticia ${i + 1}`,
    correo: `persona${i + 1}@ficticio.test`,
    curso: "Oftalmología y otitis",
    nota: 8.9,
    minima: 8,
    intentos: 1,
    fecha: "10/12/2026",
    folio: i % 3 ? `KI-2026-${String(i).padStart(6, "0")}` : null,
  })),
});

describe("reporte de aprobados en PDF", () => {
  it("incluye el resumen y a todos los alumnos con su calificación, y pagina", () => {
    const doc = crearReportePdf(reporte(60), t, null);
    const pdf = doc.output();
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    for (const x of ["Reporte de aprobados", "persona1@ficticio.test", "persona60@ficticio.test", "KI-2026-000059", "Sin emitir", "92 %"]) expect(pdf, x).toContain(x);
  });

  it("sin aprobados lo dice y no falla", () => {
    const doc = crearReportePdf(reporte(0), t, null);
    expect(doc.getNumberOfPages()).toBe(1);
    expect(doc.output()).toContain("no hay alumnos aprobados.");
  });
});
