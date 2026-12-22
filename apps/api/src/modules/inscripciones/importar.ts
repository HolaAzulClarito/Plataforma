/* Inscripción automática por listado Excel (.xlsx) o CSV (K-09 + K-10).
   Por cada correo del archivo:
   - Si el usuario ya existe: le asigna acceso aprobado al curso.
   - Si no existe: crea la cuenta con contraseña temporal segura, le asigna el curso y dispara el correo de bienvenida (K-10).
   Deja marca asignadoEn / bienvenidaEnviadaEn en la inscripción para el seguimiento de activación (K-12). */
import ExcelJS from "exceljs";
import { z } from "zod";
import {
  normalize,
  type EnrollmentImportDetailRow,
  type EnrollmentImportInputRow,
  type EnrollmentImportRequest,
  type EnrollmentImportResult,
} from "@kiron/shared";
import { hoyIso } from "../../lib/clock";
import { correoBienvenida, defaultEmailProvider, generarPasswordTemporal, type EmailProvider } from "../../lib/email";
import { badRequest, HttpError, notFound } from "../../lib/http";
import { courseTitle, findCourse } from "../cursos/service";
import { personasPorCorreo } from "../academia/personas";
import { altaUsuario, type OpcionesUsuarios } from "../usuarios/service";
import { hasApprovedEnrollment, upsertEnrollment } from "./service";

const EmailSchema = z.email().max(160);
const MAX_IMPORT_ROWS = 3000;
const PERSONAS_BATCH = 500;

/* Errores de escritura frecuentes en el dominio. Se marcan como error (no se aplican) y se sugiere la corrección. */
const DOMINIOS_CON_ERROR: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.cm": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com",
  "outlook.con": "outlook.com",
  "yahooo.com": "yahoo.com",
  "yaho.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "icloud.con": "icloud.com",
};

/* Devuelve el motivo por el que un correo no es válido, o null si está bien. */
export function motivoCorreoInvalido(raw: string): string | null {
  const c = raw.trim().replace(/^mailto:/i, "").toLowerCase();
  if (!c) return "Correo vacío";
  if (/[\s;,]/.test(c)) return "Hay más de un correo o espacios dentro de la misma celda";
  const arrobas = c.split("@").length - 1;
  if (arrobas === 0) return "Falta el símbolo @";
  if (arrobas > 1) return "Tiene más de un @";
  const [local, dominio] = c.split("@") as [string, string];
  if (!local) return "Falta el texto antes del @";
  if (!dominio) return "Falta el dominio después del @ (por ejemplo gmail.com)";
  if (!dominio.includes(".")) return "Dominio incompleto: falta la terminación (.com, .mx, etc.)";
  if (dominio.startsWith(".") || dominio.endsWith(".") || dominio.includes("..")) return "Dominio con puntos mal colocados";
  const sugerido = DOMINIOS_CON_ERROR[dominio];
  if (sugerido) return `Posible error de escritura en el dominio: ¿quisiste decir @${sugerido}?`;
  if (c.length > 160) return "Correo demasiado largo (máximo 160 caracteres)";
  if (!EmailSchema.safeParse(c).success) return "Formato inválido: contiene caracteres no permitidos";
  return null;
}

export interface ParsedSheetRow extends EnrollmentImportInputRow {
  fila: number;
}

const cellText = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    const obj = v as { text?: unknown; richText?: Array<{ text?: string }>; result?: unknown };
    if (typeof obj.text === "string") return obj.text.trim();
    if (Array.isArray(obj.richText)) return obj.richText.map((x) => x.text ?? "").join("").trim();
    if (obj.result !== undefined) return cellText(obj.result);
  }
  return String(v).trim();
};

const parseCsvLine = (line: string, sep: string): string[] => {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') inQ = false;
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === sep) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
};

const detectColumns = (headers: string[]) => {
  const norm = headers.map((h) => normalize(h));
  const findIdx = (patterns: RegExp[]) => norm.findIndex((h) => patterns.some((re) => re.test(h)));
  const emailCol = findIdx([/^correo/, /^e?-?mail/, /correo electronico/]);
  const nameCol = findIdx([/^nombre/, /^alumno/, /^medico/, /^participante/, /^usuario/]);
  const cedulaCol = findIdx([/^cedula/]);
  const siglasCol = findIdx([/^siglas/, /^nivel/, /^grado/, /^titulo/]);
  return { emailCol, nameCol, cedulaCol, siglasCol };
};

const matrixToRows = (matrix: string[][]): ParsedSheetRow[] => {
  const nonEmpty = matrix
    .map((cells, idx) => ({ fila: idx + 1, cells }))
    .filter((r) => r.cells.some((c) => c.trim().length > 0));
  if (!nonEmpty.length) return [];

  const first = nonEmpty[0]!.cells;
  const cols = detectColumns(first);
  const hasHeader = cols.emailCol >= 0 || cols.nameCol >= 0;
  const start = hasHeader ? 1 : 0;

  let emailCol = cols.emailCol;
  if (emailCol < 0) {
    /* Si no hubo encabezado explícito, busca la primera columna que parezca correo. */
    const sample = nonEmpty[start]?.cells ?? first;
    emailCol = sample.findIndex((c) => c.includes("@"));
    if (emailCol < 0) emailCol = 0;
  }
  const nameCol = cols.nameCol >= 0 ? cols.nameCol : emailCol === 0 && (nonEmpty[start]?.cells.length ?? 0) > 1 ? 1 : -1;

  return nonEmpty.slice(start).map((r) => ({
    fila: r.fila,
    correo: (r.cells[emailCol] ?? "").trim(),
    nombre: nameCol >= 0 ? (r.cells[nameCol] ?? "").trim() : "",
    cedula: cols.cedulaCol >= 0 ? (r.cells[cols.cedulaCol] ?? "").trim() || undefined : undefined,
    siglas: cols.siglasCol >= 0 ? (r.cells[cols.siglasCol] ?? "").trim() || undefined : undefined,
  }));
};

export async function parseEnrollmentFile(nombre: string, base64: string): Promise<ParsedSheetRow[]> {
  const cleanB64 = base64.includes(",") ? base64.slice(base64.indexOf(",") + 1) : base64;
  const buf = Buffer.from(cleanB64, "base64");
  if (!buf.length) throw badRequest("El archivo está vacío");
  const lower = nombre.toLowerCase();

  if (lower.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
    } catch {
      throw badRequest("No pudimos leer el archivo .xlsx. Verifica que sea un libro de Excel válido.");
    }
    const ws = wb.worksheets[0];
    if (!ws) throw badRequest("El archivo de Excel no contiene hojas");
    const matrix: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals: string[] = [];
      for (let c = 1; c <= row.cellCount; c++) vals.push(cellText(row.getCell(c).value));
      matrix.push(vals);
    });
    return matrixToRows(matrix);
  }

  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = buf.toString("utf8").replace(/^\uFEFF/, "");
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (!lines.length) return [];
    const sep = lines[0]!.includes(";") && !lines[0]!.includes(",") ? ";" : ",";
    const matrix = lines.map((l) => parseCsvLine(l, sep));
    return matrixToRows(matrix);
  }

  throw badRequest("Formato no soportado. Sube un archivo .xlsx o .csv");
}

const fallbackName = (correo: string): string => {
  const local = correo.split("@")[0] ?? "Usuario";
  const clean = local.replace(/[._-]+/g, " ").trim();
  return clean.length >= 2 ? clean.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 120) : "Usuario Kirón";
};

export interface ImportEnrollDeps {
  usuarios?: OpcionesUsuarios;
  email?: EmailProvider;
  webUrl?: string;
}

export async function importEnrollments(req: EnrollmentImportRequest, deps: ImportEnrollDeps = {}): Promise<EnrollmentImportResult> {
  if (!findCourse(req.curso)) throw notFound("Curso no encontrado");
  const titulo = courseTitle(req.curso);
  const emailProvider = deps.email ?? defaultEmailProvider;
  const webUrl = deps.webUrl || "https://kironmexico.com";
  const usuariosOpts = deps.usuarios ?? {};

  const parsed: ParsedSheetRow[] = req.archivo
    ? await parseEnrollmentFile(req.archivo.nombre, req.archivo.base64)
    : (req.filas ?? []).map((f, idx) => ({ fila: idx + 1, correo: f.correo, nombre: f.nombre ?? "", cedula: f.cedula, siglas: f.siglas }));

  if (!parsed.length) throw badRequest("El listado no contiene registros para importar");
  if (parsed.length > MAX_IMPORT_ROWS) throw badRequest(`El listado supera el límite de ${MAX_IMPORT_ROWS} registros por carga`);

  const soloValidar = req.soloValidar === true;
  const hoy = hoyIso();
  const seen = new Map<string, number>();
  const detalle: EnrollmentImportDetailRow[] = [];
  let creados = 0;
  let existentes = 0;
  let omitidos = 0;
  let errores = 0;
  let correosBienvenida = 0;

  /* Precarga en bloques de 500 correos para evitar N consultas secuenciales con listados grandes (hasta 3,000 filas). */
  const correosValidos = [
    ...new Set(
      parsed
        .map((r) => r.correo.trim().replace(/^mailto:/i, "").toLowerCase())
        .filter((c) => motivoCorreoInvalido(c) === null),
    ),
  ];
  const existingByEmail = new Map<string, Awaited<ReturnType<typeof personasPorCorreo>>[number]>();
  for (let i = 0; i < correosValidos.length; i += PERSONAS_BATCH) {
    const found = await personasPorCorreo(correosValidos.slice(i, i + PERSONAS_BATCH));
    for (const p of found) {
      if (p.correo) existingByEmail.set(p.correo.trim().toLowerCase(), p);
    }
  }

  for (const row of parsed) {
    const correo = row.correo.trim().replace(/^mailto:/i, "").toLowerCase();
    const nombreInput = (row.nombre ?? "").trim();
    const motivoInvalido = motivoCorreoInvalido(correo);
    if (motivoInvalido) {
      errores++;
      detalle.push({ fila: row.fila, correo: row.correo, nombre: nombreInput, resultado: "error", motivo: motivoInvalido });
      continue;
    }
    const filaPrevia = seen.get(correo);
    if (filaPrevia !== undefined) {
      omitidos++;
      detalle.push({ fila: row.fila, correo, nombre: nombreInput, resultado: "ya_inscrito", motivo: `Correo repetido en el archivo (ya aparece en la fila ${filaPrevia})` });
      continue;
    }
    seen.set(correo, row.fila);

    const persona = existingByEmail.get(correo);
    if (persona) {
      const alreadyActive = hasApprovedEnrollment(persona.u, req.curso);
      if (alreadyActive && !req.venceEl) {
        omitidos++;
        detalle.push({ fila: row.fila, correo, nombre: persona.nombre, resultado: "ya_inscrito", motivo: "Ya cuenta con acceso vigente" });
        continue;
      }
      if (!soloValidar) {
        const enr = upsertEnrollment(persona.u, req.curso, "approved", "Listado automático", req.venceEl);
        if (!enr.asignadoEn) enr.asignadoEn = hoy;
      }
      existentes++;
      detalle.push({ fila: row.fila, correo, nombre: persona.nombre, resultado: "asignado" });
      continue;
    }

    /* Usuario nuevo: alta automática + contraseña temporal + asignación al curso + correo de bienvenida (K-10). */
    const nombreFinal = nombreInput.length >= 2 ? nombreInput.slice(0, 120) : fallbackName(correo);
    const password = generarPasswordTemporal();
    const cedulaDigits = row.cedula ? row.cedula.replace(/\D/g, "") : "";
    const cedulaClean = /^\d{1,8}$/.test(cedulaDigits) ? cedulaDigits : null;
    const siglasClean = row.siglas && /^[A-Za-zÁÉÍÓÚÜÑ.\s]{1,16}$/.test(row.siglas.trim()) ? row.siglas.trim().toUpperCase() : null;

    /* Avisos que no impiden el alta: se informan junto a la fila. */
    const avisos: string[] = [];
    if (nombreInput.length < 2) avisos.push("Sin nombre en el archivo: se usará uno provisional");
    if (row.cedula && !cedulaClean) avisos.push("Cédula omitida (debe tener de 1 a 8 dígitos)");
    if (row.siglas && !siglasClean) avisos.push("Siglas omitidas (solo letras, máximo 16)");
    const avisoTexto = avisos.length ? avisos.join(". ") : undefined;

    if (soloValidar) {
      creados++;
      detalle.push({ fila: row.fila, correo, nombre: nombreFinal, resultado: "creado", ...(avisoTexto ? { motivo: avisoTexto } : {}) });
      continue;
    }

    try {
      await altaUsuario(
        {
          nombre: nombreFinal,
          correo,
          password,
          cedula: cedulaClean,
          siglas: siglasClean,
        },
        usuariosOpts,
      );
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : "No se pudo crear la cuenta";
      errores++;
      detalle.push({ fila: row.fila, correo, nombre: nombreFinal, resultado: "error", motivo: msg });
      continue;
    }

    const created = await personasPorCorreo([correo]);
    if (!created.length) {
      errores++;
      detalle.push({ fila: row.fila, correo, nombre: nombreFinal, resultado: "error", motivo: "La cuenta se creó pero no se pudo vincular al curso" });
      continue;
    }
    const u = created[0]!.u;
    const enr = upsertEnrollment(u, req.curso, "approved", "Listado automático", req.venceEl);
    enr.asignadoEn = hoy;

    const mailRes = await emailProvider.send(correoBienvenida({ correo, nombre: nombreFinal, password, curso: titulo, webUrl }));
    if (mailRes.enviado) {
      enr.bienvenidaEnviadaEn = hoy;
      correosBienvenida++;
    }
    creados++;
    detalle.push({
      fila: row.fila,
      correo,
      nombre: nombreFinal,
      resultado: "creado",
      correoEnviado: mailRes.enviado,
      ...(avisoTexto ? { motivo: avisoTexto } : {}),
    });
  }

  return {
    curso: req.curso,
    titulo,
    totalFilas: parsed.length,
    creados,
    existentes,
    omitidos,
    errores,
    correosBienvenida,
    proveedorCorreo: emailProvider.nombre,
    soloValidacion: soloValidar,
    detalle,
  };
}
