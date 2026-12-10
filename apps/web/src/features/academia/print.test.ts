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
