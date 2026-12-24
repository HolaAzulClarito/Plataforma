/* Configuración editable del formulario de Farmacovigilancia y reportes recibidos. */
import { Hono } from "hono";
import { z } from "zod";
import { v } from "../../lib/http";
import { hoyMx } from "../../lib/clock";

export interface FvCustomField {
  id: string;
  seccion: "1" | "2" | "3" | "4";
  etiqueta: string;
  tipo: "text" | "textarea" | "select" | "date" | "checkbox" | "file";
  requerido: boolean;
  opciones?: string[];
  placeholder?: string;
}

export interface FarmacovigilanciaConfig {
  bannerTitulo: string;
  introTitulo: string;
  introTexto: string;
  modalActivo: boolean;
  modalTitulo: string;
  modalSubtitulo: string;
  modalBtnInicio: string;
  modalBtnAceptar: string;
  avisoScrollActivo: boolean;
  avisoTitulo: string;
  avisoTexto: string;
  avisoImagen: string | null;
  sec1Titulo: string;
  sec2Titulo: string;
  sec3Titulo: string;
  sec4Titulo: string;
  excelUrl: string;
  evidenciasTexto: string;
  facturaEtiqueta: string;
  confirmacionTexto: string;
  botonEnviar: string;
  camposExtra: FvCustomField[];
}

export interface FarmacovigilanciaReport {
  folio: string;
  fecha: string;
  correo: string;
  reportante: string;
  producto: string;
  motivo: string;
  datos: Record<string, unknown>;
}

const DEFAULT_CONFIG: FarmacovigilanciaConfig = {
  bannerTitulo: "Reporte de Farmacovigilancia",
  introTitulo: "INFORMACIÓN PRIMARIA PARA LA ATENCIÓN DE INCIDENCIAS DE FÁRMACOS Y BIOLÓGICOS DE USO VETERINARIO",
  introTexto:
    "TOME SU TIEMPO PARA LLENAR Y REVISAR, QUE ESTÉN CORRECTOS LOS DATOS ASENTADOS EN ÉSTE FORMULARIO, YA QUE ÉSTO NOS AYUDARÁ A BRINDARLE UNA OPORTUNA Y MEJOR RESPUESTA.",
  modalActivo: true,
  modalTitulo: "Este es un formulario para el uso exclusivo de profesionistas en la Salud Animal.",
  modalSubtitulo: "Da click en Aceptar para continuar",
  modalBtnInicio: "Ir al inicio",
  modalBtnAceptar: "Aceptar",
  avisoScrollActivo: true,
  avisoTitulo: "AVISO DE CONFIDENCIALIDAD Y ALCANCE LEGAL",
  avisoTexto:
    "Este correo electrónico es confidencial y para uso exclusivo de la(s) persona(s) a quien(es) se dirige. Si el lector de esta transmisión electrónica no es el destinatario, se le notifica que cualquier distribución o copia de la misma está estrictamente prohibida. Las opiniones expresadas en este correo electrónico deberán ser confirmadas por escrito y firmadas por el remitente para tener validez legal, por lo que el correo electrónico no es el medio apropiado para emitir opiniones o recomendaciones formales.",
  avisoImagen: null,
  sec1Titulo: "1. Datos del (los) cliente (s) emisor (es) del reporte",
  sec2Titulo: "2. Datos del Producto Utilizado",
  sec3Titulo: "3. Motivo del reporte",
  sec4Titulo: "4. Observaciones y evidencias",
  excelUrl: "https://kironmexico.com/wp-content/uploads/2025/12/Formato_REA_GARVO-para-subir-a-plataforma.xlsx",
  evidenciasTexto: "Adjunte aquí los archivos indispensables como evidencia (Máx. 45MB por archivo):",
  facturaEtiqueta: "Adjuntar Factura (únicamente válida para médico veterinario o distribuidor) Obligatorio",
  confirmacionTexto: "Confirmo que los datos son reales, están completos y correctos",
  botonEnviar: "Enviar",
  camposExtra: [],
};

let currentConfig: FarmacovigilanciaConfig = structuredClone(DEFAULT_CONFIG);
const reports: FarmacovigilanciaReport[] = [];
let seq = 0;

const CustomFieldSchema = z.object({
  id: z.string().min(1).max(60),
  seccion: z.enum(["1", "2", "3", "4"]),
  etiqueta: z.string().trim().min(1).max(160),
  tipo: z.enum(["text", "textarea", "select", "date", "checkbox", "file"]),
  requerido: z.boolean(),
  opciones: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
  placeholder: z.string().trim().max(160).optional(),
});

const ConfigUpdateSchema = z.object({
  bannerTitulo: z.string().trim().min(1).max(160).optional(),
  introTitulo: z.string().trim().max(300).optional(),
  introTexto: z.string().trim().max(1000).optional(),
  modalActivo: z.boolean().optional(),
  modalTitulo: z.string().trim().min(1).max(300).optional(),
  modalSubtitulo: z.string().trim().max(200).optional(),
  modalBtnInicio: z.string().trim().min(1).max(60).optional(),
  modalBtnAceptar: z.string().trim().min(1).max(60).optional(),
  avisoScrollActivo: z.boolean().optional(),
  avisoTitulo: z.string().trim().min(1).max(200).optional(),
  avisoTexto: z.string().trim().min(1).max(3000).optional(),
  avisoImagen: z
    .string()
    .max(3_000_000)
    .refine((s) => /^data:image\/(jpeg|png|webp);base64,/.test(s) || /^https?:\/\//.test(s) || s.startsWith("/"), "Imagen inválida")
    .nullable()
    .optional(),
  sec1Titulo: z.string().trim().min(1).max(200).optional(),
  sec2Titulo: z.string().trim().min(1).max(200).optional(),
  sec3Titulo: z.string().trim().min(1).max(200).optional(),
  sec4Titulo: z.string().trim().min(1).max(200).optional(),
  /* Solo https:// o una ruta del sitio (QA de seguridad 24/12/2026): se pinta como href en /farmacovigilancia. */
  excelUrl: z
    .string()
    .trim()
    .max(500)
    .refine((s) => s === "" || /^https:\/\/[^\s]+$/.test(s) || /^\/(?![/\\])[^\s\\]*$/.test(s), "El formato debe ser una dirección https:// o una ruta del sitio")
    .optional(),
  evidenciasTexto: z.string().trim().max(300).optional(),
  facturaEtiqueta: z.string().trim().max(300).optional(),
  confirmacionTexto: z.string().trim().min(1).max(300).optional(),
  botonEnviar: z.string().trim().min(1).max(60).optional(),
  camposExtra: z.array(CustomFieldSchema).max(40).optional(),
});

const ReportCreateSchema = z.object({
  correo: z.string().trim().email().max(160),
  reportante: z.string().trim().min(1).max(160),
  producto: z.string().trim().min(1).max(160),
  motivo: z.string().trim().min(1).max(160),
  /* Respuestas del formulario. Acotadas (QA de seguridad 24/12/2026): el envío es anónimo y se guarda en memoria; sin
     tope, unos cientos de envíos de 5 MB tumbaban la API. */
  datos: z
    .record(z.string().max(80), z.unknown())
    .refine((d) => Object.keys(d).length <= 150, "Demasiados campos")
    .refine((d) => JSON.stringify(d).length <= 40_000, "El reporte es demasiado largo"),
});

export const farmacovigilanciaPublic = new Hono()
  .get("/farmacovigilancia/config", (c) => c.json(currentConfig))
  .post("/farmacovigilancia/reportes", v("json", ReportCreateSchema), (c) => {
    const b = c.req.valid("json");
    seq += 1;
    const year = new Date().getFullYear();
    const folio = `QK-${String(seq).padStart(4, "0")}-${year}`;
    const item: FarmacovigilanciaReport = {
      folio,
      fecha: hoyMx(),
      correo: b.correo,
      reportante: b.reportante,
      producto: b.producto,
      motivo: b.motivo,
      datos: b.datos,
    };
    reports.unshift(item);
    return c.json({ ok: true, folio }, 201);
  });

export const farmacovigilanciaAdmin = new Hono()
  .get("/farmacovigilancia/config", (c) => c.json(currentConfig))
  .put("/farmacovigilancia/config", v("json", ConfigUpdateSchema), (c) => {
    currentConfig = { ...currentConfig, ...c.req.valid("json") };
    return c.json(currentConfig);
  })
  .post("/farmacovigilancia/config/restaurar", (c) => {
    currentConfig = structuredClone(DEFAULT_CONFIG);
    return c.json(currentConfig);
  })
  .get("/farmacovigilancia/reportes", (c) => c.json(reports));
