import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { setClock } from "../src/lib/clock";
import { clearOutboxForTests, outboxForTests } from "../src/lib/email";
import { admin, get, mvz, useDemo } from "./helpers";
import { app } from "../src/app";

useDemo();

describe("Academia (administración)", () => {
  it("ajustes globales: lectura y cambio parcial", async () => {
    expect((await admin.get("/academia/ajustes")).body).toMatchObject({ ocultar: true, resumen: true, adminSinInsc: true });
    expect((await admin.patch("/academia/ajustes", { ocultar: false })).body.ocultar).toBe(false);
    expect((await admin.patch("/academia/ajustes", { pct: 0 })).status).toBe(400);
  });

  it("activar ocultar desactiva revelar respuestas en todos los exámenes", async () => {
    await admin.patch("/academia/ajustes", { ocultar: false });
    const cfg = (await admin.get("/cursos/kiroftal-2/examen")).body;
    await admin.put("/cursos/kiroftal-2/examen", { ...cfg, retro: "revelar" });
    await admin.patch("/academia/ajustes", { ocultar: true });
    expect((await admin.get("/cursos/kiroftal-2/examen")).body.retro).toBe("defecto");
  });

  it("configuración de examen por curso", async () => {
    const rows = (await admin.get("/academia/examenes")).body;
    expect(rows.find((r: { slug: string }) => r.slug === "inmunologia").config.intentos).toBe(2);
    expect((await admin.get("/cursos/no-existe/examen")).status).toBe(404);
  });

  it("libro de calificaciones con estados", async () => {
    const r = (await admin.get("/academia/calificaciones")).body;
    const by = (u: string, s: string) => r.find((x: { u: string; s: string }) => x.u === u && x.s === s);
    expect(by("MVZ Paola Ruiz", "oftalmologia")).toMatchObject({ estado: "Aprobado", nota: 9.5, avance: 100 });
    expect(by("Dr. Andrés Salinas", "dermatoendocrino")).toMatchObject({ estado: "Sin intentos", intentosUsados: 1, intentosMax: 1 });
    expect(by("MVZ Sofía Cárdenas", "diplomado-inmunologia").estado).toBe("Inactivo");
    expect(by("MVZ Diego Herrera", "inmunologia")).toMatchObject({ nota: 8.7, intentosUsados: 2 });
    expect((await admin.get("/academia/calificaciones?curso=oftalmologia")).body.every((x: { s: string }) => x.s === "oftalmologia")).toBe(true);
  });

  it("historial de un alumno", async () => {
    const h = await admin.get("/academia/calificaciones/historial?alumno=MVZ%20Diego%20Herrera&curso=inmunologia");
    expect(h.body.map((e: { texto: string }) => e.texto).join(" | ")).toMatch(/intento 2 · 8.7 · aprobado/);
    expect((await admin.get("/academia/calificaciones/historial?alumno=Nadie&curso=inmunologia")).status).toBe(404);
  });

  it("alumnos: filtros y orden", async () => {
    const all = (await admin.get("/academia/alumnos")).body;
    expect(all).toHaveLength(13);
    expect(all[0].registro).toBe("21/11/2026");
    expect((await admin.get("/academia/alumnos?orden=nombre")).body[0].nombre).toBe("MVZ Ana Lucía Torres");
    expect((await admin.get("/academia/alumnos?curso=oftalmologia")).body).toHaveLength(4);
  });

  it("detalle del alumno: datos, cursos, avance, calificación e intentos", async () => {
    const d = await admin.get("/academia/alumnos/detalle?correo=DIEGO.HERRERA%40correo-ejemplo.mx");
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({ nombre: "MVZ Diego Herrera", correo: "diego.herrera@correo-ejemplo.mx", registro: "07/01/2026" });
    const inm = d.body.cursos.find((c: { s: string }) => c.s === "inmunologia");
    expect(inm).toMatchObject({ inscripcion: "approved", estado: "Aprobado" });
    expect(inm.avance).toBeGreaterThan(0);
    expect(inm.folio).toMatch(/^KI-/);
    expect(inm.intentos.map((x: { n: number; nota: number; ok: boolean }) => [x.n, x.nota, x.ok]).at(-1)).toEqual([2, 8.7, true]);
    expect((await admin.get("/academia/alumnos/detalle?correo=nadie%40correo-ejemplo.mx")).status).toBe(404);
    expect((await admin.get("/academia/alumnos/detalle?correo=mal")).status).toBe(400);
  });

  it("ya no existen grupos ni importación de alumnos", async () => {
    expect((await admin.get("/academia/grupos")).status).toBe(404);
    expect((await admin.post("/academia/alumnos/importar", { alumnos: [{ nombre: "X", correo: "x@correo-ejemplo.mx" }] })).status).toBe(404);
  });

  it("banco de preguntas y automatizaciones", async () => {
    const q = await admin.post("/academia/banco", { texto: "¿Pregunta de ejemplo?", tipo: "om", tema: "Cardiología" });
    expect(q.status).toBe(201);
    expect((await admin.get("/academia/banco")).body[0].usos).toBe(0);
    expect((await admin.post("/academia/banco", { texto: "x", tipo: "zz", tema: "x" })).status).toBe(400);
    expect((await admin.get("/academia/automatizaciones")).body.map((x: { nombre: string }) => x.nombre)).toEqual([
      "Recordatorio de avance",
      "Examen pendiente",
      "Vencimiento del diplomado",
      "Recordatorio de webinar",
      "Recordatorio de activación de cuenta",
    ]);
    const a = await admin.patch("/academia/automatizaciones/5", { panel: true });
    expect(a.body).toMatchObject({ id: 5, panel: true, activa: true });
    expect((await admin.patch("/academia/automatizaciones/99", { panel: true })).status).toBe(404);
  });

  it("reportes: KPIs y descarga CSV con BOM", async () => {
    const r = await admin.get("/academia/reportes");
    expect(r.body.kpis.constancias).toBe(5);
    expect(r.body.porCurso.find((x: { slug: string }) => x.slug === "oftalmologia")).toMatchObject({ inscritas: 4, terminaron: 1 });
    const csv = await admin.get("/academia/reportes/alumno");
    expect(csv.headers.get("content-type")).toContain("text/csv");
    const raw = new Uint8Array(await (await app.request("/api/admin/academia/reportes/alumno", { headers: { "X-Demo-Role": "admin" } })).arrayBuffer());
    expect([...raw.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv.text).toContain("paola.ruiz@correo-ejemplo.mx");
    expect((await admin.get("/academia/reportes/inactividad")).text).toContain("Sofía");
    expect((await admin.get("/academia/reportes/otro")).status).toBe(400);
  });

  it("reporte de aprobados: coincide con Calificaciones y trae calificación, fecha y folio", async () => {
    const libro = (await admin.get<{ estado: string; nota: number }[]>("/academia/calificaciones")).body;
    const r = (await admin.get("/academia/reportes/aprobados")).body;
    const ok = libro.filter((x) => x.estado === "Aprobado");
    expect(r).toMatchObject({ generado: "26/11/2026", curso: null, inscritos: libro.length, aprobados: ok.length });
    expect(r.alumnos).toHaveLength(ok.length);
    expect(r.promedio).toBeCloseTo(ok.reduce((t, x) => t + x.nota, 0) / ok.length, 1);
    expect(r.porCurso.reduce((t: number, c: { aprobados: number }) => t + c.aprobados, 0)).toBe(ok.length);
    for (const a of r.alumnos) {
      expect(a.nota).toBeGreaterThanOrEqual(a.minima);
      expect(a.fecha).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    }
    const uno = (await admin.get("/academia/reportes/aprobados?curso=oftalmologia")).body;
    expect(uno.porCurso.map((c: { slug: string }) => c.slug)).toEqual(["oftalmologia"]);
    expect(uno.curso).toBe(uno.porCurso[0].titulo);
    expect((await admin.get("/academia/reportes/aprobados?curso=no-existe")).status).toBe(404);
    expect((await get("/api/admin/academia/reportes/aprobados", "mvz")).status).toBe(403);
  });

  it("tablero con las cifras del demo (6 meses al 26/11/2026) y CSV", async () => {
    const t = await admin.get("/tablero");
    expect(t.body).toMatchObject({ ejemplo: true, corte: "26/11/2026", cedulasPendientes: 3, inscripcionesPendientes: 2 });
    expect(t.body.porMes.map((m: { mes: string }) => m.mes)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(t.body.medicos.total).toBeGreaterThan(0);
    expect(t.body.constancias.total).toBeGreaterThan(0);
    expect(t.body.pendientes).toMatchObject({ inscripciones: 2, perfilesIncompletos: null });
    expect(t.body.topCursos.length).toBeGreaterThan(0);
    const csv = (await admin.get("/tablero?formato=csv")).text;
    expect(csv).toContain(`"Indicador","Total","Mes en curso","Mes anterior"`);
    expect(csv).toContain(`"Constancias emitidas","${t.body.constancias.total}"`);
  });

  it("K-13 y K-14: fecha de baja por curso/manual revoca acceso conservando constancias y el detalle separa acceso vigente de histórico", async () => {
    /* 1. Ficha del alumno con curso activo (inmunologia tiene constancia emitida). */
    const antes = (await admin.get("/academia/alumnos/detalle?correo=diego.herrera@correo-ejemplo.mx")).body;
    const inmAntes = antes.cursos.find((c: { s: string }) => c.s === "inmunologia");
    expect(inmAntes).toMatchObject({ accesoActivo: true, motivoInactivo: null, inscripcion: "approved" });
    expect(inmAntes.inscripcionId).toBeGreaterThan(0);
    expect(inmAntes.folio).toMatch(/^KI-/);

    /* 2. Desactivar acceso desde la ficha (PATCH /inscripciones/:id): pasa a histórico pero conserva nota, intentos y folio. */
    const desact = await admin.patch(`/inscripciones/${inmAntes.inscripcionId}`, { estado: "cancelled" });
    expect(desact.status).toBe(200);
    const trasDesact = (await admin.get("/academia/alumnos/detalle?correo=diego.herrera@correo-ejemplo.mx")).body;
    const inmHist = trasDesact.cursos.find((c: { s: string }) => c.s === "inmunologia");
    expect(inmHist).toMatchObject({ accesoActivo: false, motivoInactivo: "cancelado", inscripcion: "cancelled", estado: "Aprobado", nota: 8.7 });
    expect(inmHist.folio).toBe(inmAntes.folio);
    expect(inmHist.intentos.length).toBeGreaterThan(0);

    /* 3. Fecha de baja global del curso (K-13): al llegar el día de cierre, todos pierden acceso pero conservan constancias. */
    expect((await mvz.get("/cursos/oftalmologia/progreso")).status).toBe(200);
    const conv = await admin.post("/editor/desde-catalogo/oftalmologia");
    const cid = conv.body.curso.id;
    const upd = await admin.patch(`/editor/cursos/${cid}`, { fechaBaja: "2026-11-26" });
    expect(upd.status).toBe(200);
    expect(upd.body.curso.fechaBaja).toBe("2026-11-26");
    expect((await mvz.get("/cursos/oftalmologia/progreso")).status).toBe(403);
    expect((await mvz.get("/cursos")).body.cursos.some((x: { course: { slug: string } }) => x.course.slug === "oftalmologia")).toBe(false);
    const detLaura = (await admin.get("/academia/alumnos/detalle?correo=laura.mendez@clinica.mx")).body;
    const oft = detLaura.cursos.find((c: { s: string }) => c.s === "oftalmologia");
    expect(oft).toMatchObject({ accesoActivo: false, motivoInactivo: "vencido", venceEl: "2026-11-26" });

    /* 4. Inscripción manual con fecha de baja específica (venceEl). */
    const man = await admin.post("/inscripciones", { curso: "odontologia", correos: ["laura.mendez@clinica.mx"], venceEl: "2026-12-15" });
    expect(man.status).toBe(201);
    expect(man.body.inscritas[0].venceEl).toBe("2026-12-15");
    expect((await mvz.get("/cursos/odontologia/progreso")).status).toBe(200);
    const enrList = (await admin.get("/inscripciones?curso=odontologia")).body;
    expect(enrList.items.find((x: { correo: string }) => x.correo === "laura.mendez@clinica.mx")).toMatchObject({
      venceEfectiva: "2026-12-15",
      vencida: false,
    });
  });

  it("K-15: exporta calificaciones a Excel (.xlsx) real filtrable por curso y estado", async () => {
    const res = await app.request("/api/admin/academia/calificaciones/excel?curso=oftalmologia&estado=Aprobado", {
      headers: { "X-Demo-Role": "admin" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf[0]).toBe(0x50); // 'P'
    expect(buf[1]).toBe(0x4b); // 'K'
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Calificaciones");
    expect(ws).toBeDefined();
    expect(ws!.getRow(1).getCell(1).value).toBe("Alumno");
    expect(ws!.rowCount).toBeGreaterThanOrEqual(2);
    for (let r = 2; r <= ws!.rowCount; r++) {
      expect(ws!.getRow(r).getCell(8).value).toBe("Aprobado");
    }
    expect((await admin.get("/academia/calificaciones/excel?curso=no-existe")).status).toBe(404);
  });

  it("K-41 y K-42: filtros por mes y rango de fechas en Tablero y Reportes", async () => {
    const tMes = await admin.get("/tablero?mes=2026-11");
    expect(tMes.status).toBe(200);
    expect(tMes.body.porMes.map((m: { mes: string }) => m.mes)).toEqual(["2026-11"]);
    const tRango = await admin.get("/tablero?desde=2026-10-01&hasta=2026-11-30");
    expect(tRango.status).toBe(200);
    expect(tRango.body.porMes.map((m: { mes: string }) => m.mes)).toEqual(["2026-10", "2026-11"]);
    expect((await admin.get("/tablero?desde=2026-12-01&hasta=2026-11-01")).status).toBe(400);

    const rAll = (await admin.get("/academia/reportes")).body;
    const rNov = (await admin.get("/academia/reportes?mes=2026-11")).body;
    expect(rNov.kpis.constancias).toBeLessThanOrEqual(rAll.kpis.constancias);
    expect((await admin.get("/academia/reportes?desde=2026-12-01&hasta=2026-11-01")).status).toBe(400);
  });

  it("K-43: reporte por instructor agrupa correctamente por ponente y nunca devuelve [FALTA DATO]", async () => {
    const c1 = (await admin.post("/editor/desde-catalogo/oftalmologia")).body.curso;
    const c2 = (await admin.post("/editor/desde-catalogo/inmunologia")).body.curso;
    await admin.patch(`/editor/cursos/${c1.id}`, { instructor: "Dr. Carlos Vega" });
    await admin.patch(`/editor/cursos/${c2.id}`, { instructor: "Dr. Carlos Vega" });

    const r = (await admin.get("/academia/reportes")).body;
    const vega = r.porInstructor.find((x: { instructor: string }) => x.instructor === "Dr. Carlos Vega");
    expect(vega).toBeDefined();
    expect(vega.cursos).toBe(2);
    expect(vega.inscritas).toBeGreaterThanOrEqual(4);
    expect(r.porInstructor.some((x: { instructor: string }) => x.instructor.includes("FALTA DATO"))).toBe(false);

    const csv = (await admin.get("/academia/reportes/instructor")).text;
    expect(csv).toContain("Dr. Carlos Vega");
    expect(csv).not.toContain("[FALTA DATO]");
  });

  it("K-09, K-10 y K-12: importa listado .xlsx (crea nuevo + asigna existente + bienvenida) y dispara recordatorio configurable", async () => {
    clearOutboxForTests();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Alumnos");
    ws.addRow(["Nombre", "Correo"]);
    ws.addRow(["MVZ Karla Medina", "karla.medina@correo-ejemplo.mx"]);
    ws.addRow(["Dra. Sofía Luna", "sofia.luna@correo-ejemplo.mx"]);
    ws.addRow(["Repetida", "sofia.luna@correo-ejemplo.mx"]);
    ws.addRow(["Malo", "no-es-correo"]);
    const base64 = Buffer.from(await wb.xlsx.writeBuffer()).toString("base64");

    const imp = await admin.post("/inscripciones/importar", {
      curso: "odontologia",
      archivo: { nombre: "nuevos.xlsx", base64 },
    });
    expect(imp.status).toBe(201);
    expect(imp.body).toMatchObject({
      curso: "odontologia",
      totalFilas: 4,
      creados: 1,
      existentes: 1,
      omitidos: 1,
      errores: 1,
      correosBienvenida: 1,
    });
    /* K-10: correo de bienvenida enviado para la cuenta nueva. */
    expect(outboxForTests().some((m) => m.para === "sofia.luna@correo-ejemplo.mx" && m.tipo === "bienvenida")).toBe(true);

    /* K-12: registro de activaciones y recordatorio configurable en días. */
    const acts = (await admin.get("/academia/activaciones")).body;
    expect(acts.some((a: { correo: string; activadoEn: string | null }) => a.correo === "sofia.luna@correo-ejemplo.mx" && a.activadoEn === null)).toBe(true);

    const upd = await admin.patch("/academia/automatizaciones/7", { dias: 1 });
    expect(upd.status).toBe(200);
    expect(upd.body.dias).toBe(1);

    /* Antes de que pase 1 día, no manda recordatorio. */
    const pronto = await admin.post("/academia/recordatorios/ejecutar", {});
    expect(pronto.status).toBe(200);
    expect(pronto.body.enviados).toBe(0);

    /* Dos días después (28/11/2026), detecta cuentas sin activar y envía recordatorios una sola vez. */
    setClock(() => new Date("2026-11-28T18:00:00Z"));
    try {
      const rem = await admin.post("/academia/recordatorios/ejecutar", {});
      expect(rem.status).toBe(200);
      expect(rem.body.dias).toBe(1);
      expect(rem.body.enviados).toBe(2);
      expect(outboxForTests().some((m) => m.para === "sofia.luna@correo-ejemplo.mx" && m.tipo === "recordatorio_activacion")).toBe(true);
      /* Segunda ejecución: idempotente, no duplica correos. */
      const rem2 = await admin.post("/academia/recordatorios/ejecutar", {});
      expect(rem2.body.enviados).toBe(0);
      expect(rem2.body.yaNotificados).toBe(2);
    } finally {
      setClock(() => new Date("2026-11-26T18:00:00Z"));
    }
  });
});
