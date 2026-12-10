import { describe, expect, it } from "vitest";
import type { CertTemplate } from "@kiron/shared";
import { certSheetHtml, printDoc } from "./print";

const t = (s: string) => s;
const VAR = { x: 50, y: 50, size: 20, on: true };
const tpl = (orientacion: CertTemplate["orientacion"]): CertTemplate => ({
  id: "c1",
  nombre: "Plantilla",
  estado: "published",
  orientacion,
  cursos: [],
  vars: { nombre: VAR, curso: VAR, fecha: VAR, folio: VAR, qr: { ...VAR, on: false } },
});
const DATOS = { nombre: "Laura Méndez", curso: "Curso", fecha: "26/11/2026", folio: "KI-2026-000777" };

/* Ventana falsa: guarda el HTML que se escribe. */
const fakeWindow = () => {
  let html = "";
  const w = { document: { open: () => undefined, write: (s: string) => (html += s), close: () => undefined } } as unknown as Window;
  return { w, html: () => html };
};

describe("constancia imprimible: orientación de la plantilla", () => {
  it("la hoja vertical lleva su clase y la horizontal no", () => {
    expect(certSheetHtml(tpl("vertical"), null, DATOS, t)).toContain('class="cert-sheet cert-v" data-orientacion="vertical"');
    expect(certSheetHtml(tpl("horizontal"), null, DATOS, t)).toContain('class="cert-sheet" data-orientacion="horizontal"');
  });

  it("el documento fija la hoja carta en la orientación pedida", () => {
    const v = fakeWindow();
    printDoc("Certificado", "<p>x</p>", t, "es", v.w, "portrait");
    expect(v.html()).toContain("@page{size:letter portrait}");
    const h = fakeWindow();
    printDoc("Certificado", "<p>x</p>", t, "es", h.w, "landscape");
    expect(h.html()).toContain("@page{size:letter landscape}");
    const sin = fakeWindow();
    printDoc("Material", "<p>x</p>", t, "es", sin.w);
    expect(sin.html()).not.toContain("@page");
  });
});

describe("constancia con su diseño original de Kirón", () => {
  const original: CertTemplate = {
    ...tpl("vertical"),
    id: "webinar_15567",
    aspecto: 0.7727,
    vars: {
      nombre: { x: 50, y: 34.5, size: 24, on: true, w: 60, peso: 700, color: "#1f3f8f" },
      curso: { ...VAR, on: false },
      fecha: { ...VAR, on: false },
      folio: { ...VAR, on: false },
      qr: { ...VAR, on: false },
    },
  };

  it("la hoja toma la proporción del diseño y solo dibuja el nombre, con el peso y color del diseño", () => {
    const html = certSheetHtml(original, "https://almacen.test/constancias/kiron/webinar_15567.jpg", DATOS, t);
    expect(html).toContain('style="aspect-ratio:0.773;"');
    expect(html).toContain('src="https://almacen.test/constancias/kiron/webinar_15567.jpg"');
    expect(html).toContain("font-weight:700;color:#1f3f8f;");
    expect(html.match(/class="cert-var/g)).toHaveLength(1);
    expect(html).toContain("Laura Méndez");
    expect(html).not.toContain("<svg");
  });

  it("un nombre largo se achica para caber en su espacio", () => {
    const tam = (nombre: string) => Number(/font-size:([\d.]+)cqw/.exec(certSheetHtml(original, "x.jpg", { ...DATOS, nombre }, t))![1]);
    expect(tam("Ana López")).toBeCloseTo(24 / 8.8, 2);
    expect(tam("María Fernanda de los Ángeles Gutiérrez Hernández")).toBeLessThan(24 / 8.8);
  });

  it("el documento limpio no lleva la barra de ejemplo ni márgenes", () => {
    const v = fakeWindow();
    printDoc("Certificado", "<div>hoja</div>", t, "es", v.w, "portrait", true);
    expect(v.html()).toContain("@page{size:letter portrait;margin:0}");
    expect(v.html()).not.toContain("Documento de ejemplo");
    expect(v.html()).not.toContain("kiron-logo.png");
  });
});
