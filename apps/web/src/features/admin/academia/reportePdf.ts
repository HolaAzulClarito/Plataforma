/* Reporte de aprobados en PDF para supervisión: resumen, resultado por curso y detalle de cada alumno. Este módulo y jsPDF se
   cargan solo al pedir el reporte. */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { ReporteAprobados } from "@kiron/shared";
import type { TFunction } from "../../../i18n";

type RGB = [number, number, number];
/* Colores de styles/tokens.css: --ink, --muted, --web-blue, --surface-alt y --border. */
const TINTA: RGB = [24, 24, 24];
const GRIS: RGB = [105, 114, 125];
const VERDE: RGB = [87, 127, 0];
const FONDO: RGB = [240, 244, 245];
const LINEA: RGB = [229, 229, 229];
const MARGEN = 14;

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
const nota = (n: number | null) => (n === null ? "—" : n.toFixed(1));

/* logo: PNG como data URL; null = sin logo. */
export function crearReportePdf(r: ReporteAprobados, t: TFunction, logo: string | null): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "letter" });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const titulo = t("Reporte de aprobados");
  doc.setProperties({ title: `${titulo} · Kirón`, author: "Laboratorios Kirón" });

  if (logo) doc.addImage(logo, "PNG", ancho - MARGEN - 28, 10, 28, 16.24, undefined, "FAST");
  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(...TINTA);
  doc.text(titulo, MARGEN, 18);
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...GRIS);
  doc.text(`${r.curso ?? t("Todos los cursos")} · ${t("Generado el")} ${r.generado}`, MARGEN, 25);

  const datos: [string, string][] = [
    [t("Inscritos"), String(r.inscritos)],
    [t("Aprobados"), String(r.aprobados)],
    [t("Porcentaje de aprobación"), pct(r.aprobados, r.inscritos)],
    [t("Promedio de aprobados"), nota(r.promedio)],
  ];
  const caja = (ancho - MARGEN * 2 - 4 * (datos.length - 1)) / datos.length;
  datos.forEach(([etiqueta, valor], i) => {
    const x = MARGEN + i * (caja + 4);
    doc.setFillColor(...FONDO).roundedRect(x, 32, caja, 19, 1.5, 1.5, "F");
    doc.setFontSize(9).setTextColor(...GRIS).text(etiqueta, x + 4, 38.5);
    doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(...TINTA).text(valor, x + 4, 46.5);
    doc.setFont("helvetica", "normal");
  });

  const estilo = {
    theme: "grid" as const,
    margin: { left: MARGEN, right: MARGEN, top: 16, bottom: 16 },
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 2, textColor: TINTA, lineColor: LINEA, lineWidth: 0.2 },
    headStyles: { fillColor: VERDE, textColor: [255, 255, 255] as RGB, fontStyle: "bold" as const },
    rowPageBreak: "avoid" as const,
  };
  const seccion = (texto: string, y: number) => {
    doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(...TINTA).text(texto, MARGEN, y);
  };

  seccion(t("Resultado por curso"), 60);
  autoTable(doc, {
    ...estilo,
    startY: 63,
    head: [[t("Curso"), t("Inscritos"), t("Aprobados"), t("% de aprobación"), t("Promedio")]],
    body: r.porCurso.map((c) => [c.titulo, c.inscritos, c.aprobados, pct(c.aprobados, c.inscritos), nota(c.promedio)]),
    columnStyles: { 1: { cellWidth: 28 }, 2: { cellWidth: 28 }, 3: { cellWidth: 36 }, 4: { cellWidth: 28 } },
  });

  let y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 11;
  /* El título del detalle no se queda solo al pie de la hoja. */
  if (y > alto - 40) {
    doc.addPage();
    y = 18;
  }
  seccion(t("Detalle de alumnos aprobados"), y);
  if (r.alumnos.length)
    autoTable(doc, {
      ...estilo,
      startY: y + 3,
      head: [[t("Alumno"), t("Correo"), t("Curso"), t("Calificación"), t("Mínima"), t("Intentos"), t("Fecha"), t("Certificado")]],
      body: r.alumnos.map((a) => [a.nombre, a.correo || "—", a.curso, nota(a.nota), nota(a.minima), a.intentos, a.fecha ?? "—", a.folio ?? t("Sin emitir")]),
      columnStyles: { 0: { cellWidth: 50, fontStyle: "bold" }, 1: { cellWidth: 56 }, 3: { cellWidth: 22 }, 4: { cellWidth: 17 }, 5: { cellWidth: 17 }, 6: { cellWidth: 21 }, 7: { cellWidth: 31 } },
    });
  else {
    doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...GRIS);
    doc.text(t("Todavía no hay alumnos aprobados."), MARGEN, y + 8);
  }

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i).setFont("helvetica", "normal").setFontSize(8).setTextColor(...GRIS);
    doc.text(t("Contiene datos personales. Uso interno de Laboratorios Kirón."), MARGEN, alto - 8);
    doc.text(t("Página {n} de {total}").replace("{n}", String(i)).replace("{total}", String(paginas)), ancho - MARGEN, alto - 8, { align: "right" });
  }
  return doc;
}

/* Sin logo el reporte sale igual. */
const leerLogo = async (): Promise<string | null> => {
  try {
    const res = await fetch("/img/kiron-logo.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((ok) => {
      const f = new FileReader();
      f.onload = () => ok(typeof f.result === "string" ? f.result : null);
      f.onerror = () => ok(null);
      f.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

export const descargarReportePdf = async (r: ReporteAprobados, slug: string, t: TFunction): Promise<void> => {
  crearReportePdf(r, t, await leerLogo()).save(`reporte-aprobados-${slug || "todos"}-${r.generado.split("/").reverse().join("-")}.pdf`);
};
