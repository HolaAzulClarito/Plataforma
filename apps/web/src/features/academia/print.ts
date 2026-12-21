/* Documentos imprimibles (printDoc del demo): constancias y material de la lección.
   Abre una ventana nueva con los estilos de la app y la barra de descarga (botón "Descargar o imprimir").
   El HTML se arma aquí con texto escapado: los datos de la API nunca se insertan sin escapar. */
import { tamNombre, todayMx, type CertTemplate, type CertVarKey, type CertificateDocument } from "@kiron/shared";
import { qrCells } from "../../components/QrCode";
import type { TFunction } from "../../i18n";
import { apiGet, ApiError } from "../../lib/api";
import { toast } from "../../state/toasts";

export const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/* QR de ejemplo como SVG (mismo patrón que <QrCode>). */
export function qrSvg(seed: string, size = 120): string {
  const n = 25;
  const cell = size / n;
  const rects = qrCells(seed)
    .map(([x, y]) => `<rect x="${x * cell}" y="${y * cell}" width="${cell + 0.2}" height="${cell + 0.2}"/>`)
    .join("");
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" fill="#181818" role="img" aria-label="QR">${rects}</svg>`;
}

/* Copia las hojas de estilo cargadas (en desarrollo son <style>, en producción <link>) para que el documento
   use las mismas clases que la app. */
const styles = (): string =>
  [...document.querySelectorAll<HTMLElement>('style, link[rel="stylesheet"]')].map((n) => n.outerHTML).join("");

const openWindow = (): Window | null => {
  const w = window.open("", "_blank");
  if (!w) toast("Permite ventanas emergentes para abrir el PDF");
  return w;
};

/* `page` fija la orientación de la hoja al imprimir o guardar en PDF (tamaño carta). `limpio`: el documento es solo el
   cuerpo, sin la barra ni el pie de la plataforma y sin márgenes (constancias con su diseño original). */
/* Barra de descarga (K-31, 21/12/2026): botón verde grande y la instrucción, arriba del documento; no se imprime. */
const BARRA_CSS =
  ".noprint{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:14px 22px;padding:18px 20px;background:#F0F4F5;border-bottom:1px solid #E5E5E5;text-align:center}" +
  ".noprint p{margin:0;font:500 15px var(--f-body);color:#181818;max-width:520px}" +
  ".btn-descarga{display:inline-flex;align-items:center;gap:10px;padding:16px 30px;border:0;border-radius:50px;background:#8CC802;color:#181818;font:700 17px var(--f-display);cursor:pointer;transition:background .2s,box-shadow .2s,transform .2s}" +
  ".btn-descarga:hover{background:#9BD71C;box-shadow:0 10px 24px rgba(140,200,2,.38);transform:translateY(-2px)}" +
  ".btn-descarga:active{background:#7DB402;box-shadow:none;transform:none}" +
  ".btn-descarga svg{width:20px;height:20px}" +
  "@media print{.noprint{display:none}}";
const ICONO_DESCARGA =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/></svg>';
const barraDescarga = (t: TFunction): string =>
  `<div class="noprint"><p>${esc(t("Da clic en «Descargar o imprimir» y, en Destino, elige «Guardar como PDF» para descargarlo, o tu impresora para imprimirlo."))}</p>` +
  `<button class="btn-descarga" type="button" onclick="print()">${ICONO_DESCARGA}${esc(t("Descargar o imprimir"))}</button></div>`;

export function printDoc(title: string, body: string, t: TFunction, lang: string, win?: Window | null, page?: "landscape" | "portrait", limpio = false): boolean {
  const w = win ?? openWindow();
  if (!w) return false;
  w.document.open();
  const base = location.origin + "/";
  if (limpio) {
    w.document.write(
      `<!doctype html><html lang="${lang === "en" ? "en" : "es-MX"}"><head><meta charset="utf-8"><title>${esc(title)}</title><base href="${base}">${styles()}` +
        `<style>html,body{margin:0;background:#fff;padding:0}.doc-limpio{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:calc(100vh - 90px);padding:20px 0}.doc-limpio .cert-sheet{border:0;border-radius:0;box-shadow:none}.doc-limpio .cert-pie{margin:6px 0 0;font:500 10px var(--f-body);color:#69727D;text-align:center}${BARRA_CSS}@media print{.doc-limpio{min-height:100vh;padding:0}}@page{size:letter ${page ?? "portrait"};margin:0}</style></head>` +
        `<body>${barraDescarga(t)}<div class="doc-limpio">${body}</div></body></html>`,
    );
    w.document.close();
    return true;
  }
  w.document.write(
    `<!doctype html><html lang="${lang === "en" ? "en" : "es-MX"}"><head><meta charset="utf-8"><title>${esc(title)}</title><base href="${base}">${styles()}` +
      `<style>body{background:#fff;padding:0}.doc{max-width:760px;margin:0 auto;padding:48px 40px;font-size:14px}.doc h1{font-size:30px;margin:18px 0 6px}.doc .bar{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #b42318;padding-bottom:14px}.doc .foot{margin-top:40px;font-size:11.5px;color:#69727D;border-top:1px solid #E5E5E5;padding-top:12px}${BARRA_CSS}.doc .cert-v{max-width:540px;margin-left:auto;margin-right:auto}${page ? `@page{size:letter ${page}}` : ""}</style></head>` +
      `<body>${barraDescarga(t)}` +
      `<div class="doc"><div class="bar"><img src="/img/kiron-logo.png" style="height:52px" alt="Kirón"></div>${body}` +
      `<div class="foot">${esc(t("Laboratorios Kirón México · kironmexico.com · Generado desde la plataforma"))} · ${todayMx()}</div></div></body></html>`,
  );
  w.document.close();
  return true;
}

const certBase = (t: TFunction) =>
  `<div class="cert-base"><img src="/img/kiron-logo.png" alt="Kirón"><b>${esc(t("CERTIFICADO"))}</b><span>${esc(t("Se otorga a"))}</span><i></i><em>${esc(t("por aprobar"))}</em></div>`;

/* Hoja de la plantilla: imagen base (o diseño por defecto) con las variables en su posición (certSheet del demo). */
const COLOR_RE = /^#[0-9a-f]{3,8}$/i;
const num = (n: number): string => String(Math.round(n * 1000) / 1000);

/* Hoja de la plantilla: imagen base (o diseño por defecto) con las variables en su posición (certSheet del demo).
   Diseños originales (tpl.aspecto): la hoja toma la proporción de la imagen y el nombre se achica para caber en su ancho
   (tamNombre), con el peso y el color del diseño. `estilo`: estilo extra de la hoja (ancho al imprimir). */
export function certSheetHtml(tpl: CertTemplate, imagen: string | null, d: CertificateDocument["datos"], t: TFunction, estilo = ""): string {
  const bg = imagen ? `<img class="cert-bg" src="${esc(imagen)}" alt="">` : certBase(t);
  const vars = (Object.entries(tpl.vars) as Array<[CertVarKey, CertTemplate["vars"][CertVarKey]]>)
    .filter(([, v]) => v.on)
    .map(([k, v]) => {
      const size = k === "nombre" ? tamNombre(d.nombre, v) : v.size;
      const extra = `${v.peso ? `font-weight:${Math.round(v.peso)};` : ""}${v.color && COLOR_RE.test(v.color) ? `color:${v.color};` : ""}`;
      const style = `left:${v.x}%;top:${v.y}%;${k === "qr" ? `width:${num(size / 8.8)}cqw` : `font-size:${num(size / 8.8)}cqw`};${extra}`;
      const inner = k === "qr" ? qrSvg(d.folio, 120) : `<span>${esc(d[k])}</span>`;
      return `<div class="cert-var ${k === "qr" ? "qr" : ""}" style="${style}">${inner}</div>`;
    })
    .join("");
  const aspecto = tpl.aspecto ? `aspect-ratio:${num(tpl.aspecto)};` : "";
  const style = aspecto || estilo ? ` style="${aspecto}${estilo}"` : "";
  return `<div class="cert-sheet${tpl.orientacion === "vertical" ? " cert-v" : ""}" data-orientacion="${tpl.orientacion}"${style}>${bg}${vars}</div>`;
}

/* Constancia con su diseño original: solo la hoja a página completa y, abajo, el folio para verificarla. */
export const esDisenoOriginal = (doc: CertificateDocument): boolean => !!doc.plantilla?.aspecto && !!doc.imagen;

function certificadoOriginalHtml(doc: CertificateDocument, t: TFunction): string {
  const a = doc.plantilla!.aspecto!;
  /* Cabe en la página: el ancho que permite el alto disponible (deja lugar para el folio), sin pasar del ancho. */
  const estilo = `width:min(100vw,calc((100vh - 26px) * ${num(a)}))`;
  return (
    certSheetHtml(doc.plantilla!, doc.imagen, doc.datos, t, estilo) +
    `<p class="cert-pie">${esc(t("Folio:"))} ${esc(doc.datos.folio)} · ${esc(t("Verifica en kironmexico.com/verificar"))}</p>`
  );
}

export function certificateHtml(doc: CertificateDocument, t: TFunction): string {
  const { constancia: c, plantilla, imagen, datos } = doc;
  if (plantilla)
    return (
      `<div style="margin-top:20px">${certSheetHtml(plantilla, imagen, datos, t)}</div>` +
      `<p style="font-size:12px;color:#69727D;margin-top:12px">${esc(t("Plantilla"))} «${esc(plantilla.nombre)}» · ${esc(t("verifica en kironmexico.com/verificar · QR y datos de ejemplo."))}</p>`
    );
  const webinar = c.tipo === "webinar";
  return (
    `<div style="text-align:center;padding:30px 0"><p style="font:700 13px Montserrat;letter-spacing:.2em;color:#577F00">${esc(t(webinar ? "CONSTANCIA DE ASISTENCIA" : "CERTIFICADO DE PARTICIPACIÓN Y APROBACIÓN"))}</p>` +
    `<p style="margin-top:22px;color:#69727D">${esc(t("Se otorga a"))}</p><h1 style="font-size:40px">${esc(datos.nombre)}</h1>` +
    `<p style="color:#69727D">${esc(t(webinar ? "por asistir al webinar" : "por aprobar el curso"))}</p><h2 style="font-size:24px;margin-top:8px">${esc(datos.curso)}</h2>` +
    `<div style="display:flex;justify-content:center;align-items:center;gap:28px;margin-top:34px"><div>${qrSvg(datos.folio, 110)}</div>` +
    `<div style="text-align:left"><p><b>${esc(t("Folio:"))}</b> ${esc(datos.folio)}</p><p><b>${esc(t("Fecha:"))}</b> ${esc(datos.fecha)}</p>` +
    `<p style="font-size:12px;color:#69727D">${esc(t("Verifica en kironmexico.com/verificar"))}<br>${esc(t("QR de ejemplo · datos de ejemplo"))}</p></div></div></div>`
  );
}

/* Abre un documento de constancia para imprimir o guardar en PDF: el diseño original a página completa o la hoja de la
   plantilla. */
function abrirConstancia(doc: CertificateDocument, t: TFunction, lang: string, w: Window): void {
  const folio = doc.datos.folio;
  const page = doc.plantilla?.orientacion === "vertical" ? "portrait" : "landscape";
  if (esDisenoOriginal(doc)) printDoc(`${t("Certificado")} ${folio}`, certificadoOriginalHtml(doc, t), t, lang, w, page, true);
  else printDoc(`${t("Certificado")} ${folio}`, certificateHtml(doc, t), t, lang, w, page);
}

/* Constancia del médico (APP.certificate): la pide a la API y abre el documento para imprimir o guardar en PDF.
   La ventana se abre antes de la llamada para que el navegador no la bloquee. base: /api/me/constancias (médico) o
   /api/admin/constancias/folio (administrador, cualquier constancia). */
/* orientacion "vertical": la versión vertical del curso o webinar (solo si la constancia trae vertical: true). */
export async function downloadCertificate(folio: string, t: TFunction, lang: string, base = "/api/me/constancias", orientacion: "horizontal" | "vertical" = "horizontal"): Promise<void> {
  const w = openWindow();
  if (!w) return;
  try {
    const q = orientacion === "vertical" ? "?orientacion=vertical" : "";
    abrirConstancia(await apiGet<CertificateDocument>(`${base}/${encodeURIComponent(folio)}${q}`), t, lang, w);
  } catch (e) {
    w.close();
    toast(e instanceof ApiError ? e.message : "No pudimos abrir el certificado");
  }
}

/* Vista previa de impresión de un diseño con datos de ejemplo (administrador). */
export function previewCertificate(doc: CertificateDocument, t: TFunction, lang: string): void {
  const w = openWindow();
  if (w) abrirConstancia(doc, t, lang, w);
}

/* Presentación de la lección (APP.material). */
export function printMaterial(title: string, n: number, t: TFunction, lang: string): void {
  const nn = String(n).padStart(2, "0");
  printDoc(
    t("Material"),
    `<h1>${esc(title)}</h1><p style="color:#69727D">${esc(t(`Lección ${nn} · presentación`))}</p><div class="notice" style="margin-top:20px">${esc(
      t("El contenido de la presentación lo carga el ponente desde el administrador de la academia. Este documento es de ejemplo."),
    )}</div>`,
    t,
    lang,
  );
}
