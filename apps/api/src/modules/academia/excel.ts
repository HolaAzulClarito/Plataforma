/* Exportación a Excel (.xlsx) del libro de calificaciones (K-15). */
import ExcelJS from "exceljs";
import type { GradebookRow } from "@kiron/shared";

export interface GradebookExcelRow extends GradebookRow {
  folio: string | null;
}

export async function buildGradebookExcel(rows: readonly GradebookExcelRow[], tituloFiltro?: string): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Laboratorios Kirón";
  wb.created = new Date();

  const ws = wb.addWorksheet("Calificaciones", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  ws.columns = [
    { header: "Alumno", key: "nombre", width: 32 },
    { header: "Correo", key: "correo", width: 34 },
    { header: "Curso", key: "titulo", width: 38 },
    { header: "Avance (%)", key: "avance", width: 13 },
    { header: "Calificación", key: "nota", width: 14 },
    { header: "Intentos", key: "intentos", width: 14 },
    { header: "Último acceso", key: "ultimoAcceso", width: 16 },
    { header: "Estado", key: "estado", width: 16 },
    { header: "Folio constancia", key: "folio", width: 22 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF577F00" } };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.border = {
      bottom: { style: "thin", color: { argb: "FF3F5D00" } },
    };
  });

  for (const r of rows) {
    const row = ws.addRow({
      nombre: r.nombre,
      correo: r.correo,
      titulo: r.titulo,
      avance: r.avance / 100,
      nota: r.nota !== null ? Number(r.nota.toFixed(1)) : "",
      intentos: r.intentosMax === null ? `${r.intentosUsados} / sin límite` : `${r.intentosUsados} de ${r.intentosMax}`,
      ultimoAcceso: r.ultimoAcceso || "—",
      estado: r.estado,
      folio: r.folio ?? "Sin emitir",
    });
    row.getCell("avance").numFmt = "0%";
    if (r.nota !== null) row.getCell("nota").numFmt = "0.0";
  }

  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, rows.length + 1), column: 9 },
  };

  if (tituloFiltro) {
    wb.subject = `Calificaciones · ${tituloFiltro}`;
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf);
}
