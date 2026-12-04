import { describe, expect, it } from "vitest";
import { compactProduct, descBlocks, expandProduct, isPublic, isScheduled, matchesProduct, productCategories, productGallery, uniqueSlug } from "./productos";
import type { Product } from "./types";

const base: Product = { name: "Spirocard Duo 10", slug: "spirocard-duo-10", cat: "Cardiológicos", img: "https://x.mx/a.webp" };
const now = new Date("2026-12-04T12:00:00Z");

describe("productos administrables", () => {
  it("expandProduct llena los defaults y compactProduct los quita (ida y vuelta)", () => {
    const full = expandProduct(base);
    expect(full).toMatchObject({ status: "published", inventoryStatus: "in_stock", images: [], categories: [] });
    expect(compactProduct(full)).toEqual(base);
  });

  it("compactProduct conserva los obligatorios aunque estén vacíos y quita falsos y vacíos", () => {
    expect(compactProduct({ ...base, img: "", isNew: false, sku: "", species: [], status: "draft", stock: 0 })).toEqual({ ...base, img: "", status: "draft", stock: 0 });
  });

  it("isPublic: borrador y fecha futura no se ven; sin estado = publicado", () => {
    expect(isPublic(base, now)).toBe(true);
    expect(isPublic({ status: "draft" }, now)).toBe(false);
    expect(isPublic({ status: "published", publishedAt: "2026-12-05T00:00:00.000Z" }, now)).toBe(false);
    expect(isPublic({ status: "published", publishedAt: "2026-12-01T00:00:00.000Z" }, now)).toBe(true);
    expect(isScheduled({ status: "published", publishedAt: "2026-12-05T00:00:00.000Z" }, now)).toBe(true);
  });

  it("uniqueSlug agrega sufijo cuando el slug está ocupado", () => {
    expect(uniqueSlug("Ácido Nuevo", [])).toBe("acido-nuevo");
    expect(uniqueSlug("acido-nuevo", ["acido-nuevo", "acido-nuevo-2"])).toBe("acido-nuevo-3");
    expect(uniqueSlug("¿?", [])).toBe("producto");
  });

  it("galería y categorías ponen primero la principal, sin repetidas", () => {
    expect(productGallery({ img: "a", images: ["b", "a", ""] })).toEqual(["a", "b"]);
    expect(productGallery({ img: "", images: ["b"] })).toEqual(["b"]);
    expect(productCategories({ cat: "A", categories: ["B", "A"] })).toEqual(["A", "B"]);
  });

  it("matchesProduct busca por nombre o SKU sin acentos", () => {
    expect(matchesProduct({ name: "Cicatryvet Spray", sku: "KI-001" }, "cicatry")).toBe(true);
    expect(matchesProduct({ name: "Cicatryvet Spray", sku: "KI-001" }, "ki-0")).toBe(true);
    expect(matchesProduct({ name: "Ácido" }, "acido")).toBe(true);
    expect(matchesProduct({ name: "Otro" }, "x")).toBe(false);
  });

  it("descBlocks separa secciones y párrafos sin interpretar HTML", () => {
    expect(descBlocks("Intro\n\n## Dosis\n1 tableta\n<b>x</b>")).toEqual([
      { kind: "p", text: "Intro" },
      { kind: "h", text: "Dosis" },
      { kind: "p", text: "1 tableta\n<b>x</b>" },
    ]);
    expect(descBlocks(undefined)).toEqual([]);
  });
});
