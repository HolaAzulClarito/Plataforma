import { describe, expect, it } from "vitest";
import { esFolio, normalizarFolio } from "./api";
import { nombreParaConstancia, tamNombre } from "./constancias";

describe("nombreParaConstancia", () => {
  it("quita el grado y los espacios de más", () => {
    expect(nombreParaConstancia("  Dra.   Ana  Ficticia López ")).toBe("Ana Ficticia López");
    expect(nombreParaConstancia("MVZ Juan Pérez")).toBe("Juan Pérez");
    expect(nombreParaConstancia("M. en C. Laura Méndez")).toBe("Laura Méndez");
  });

  it("pone en formato de nombre propio lo capturado todo en mayúsculas o todo en minúsculas", () => {
    expect(nombreParaConstancia("MARÍA DE LA LUZ PÉREZ")).toBe("María de la Luz Pérez");
    expect(nombreParaConstancia("juan del valle y garcía")).toBe("Juan del Valle y García");
    expect(nombreParaConstancia("ANA SOFÍA RUIZ-GÓMEZ")).toBe("Ana Sofía Ruiz-Gómez");
    expect(nombreParaConstancia("DE LA O MARTÍN")).toBe("De la O Martín");
  });

  it("respeta el nombre que ya trae mayúsculas y minúsculas", () => {
    expect(nombreParaConstancia("Luis de León MacGregor")).toBe("Luis de León MacGregor");
    expect(nombreParaConstancia("ÁNGEL Ruiz")).toBe("ÁNGEL Ruiz");
  });
});

describe("tamNombre", () => {
  it("sin ancho definido usa el tamaño del diseño", () => {
    expect(tamNombre("Un nombre muy, muy largo para cualquier espacio", { size: 30 })).toBe(30);
  });

  it("un nombre que cabe conserva su tamaño y uno largo se achica hasta caber, nunca a menos de la mitad", () => {
    const v = { size: 30, w: 70, peso: 400 };
    expect(tamNombre("Ana López", v)).toBe(30);
    const largo = "María Fernanda de los Ángeles Gutiérrez Hernández";
    const t = tamNombre(largo, v);
    expect(t).toBeLessThan(30);
    expect(largo.length * 0.58 * t).toBeLessThanOrEqual(0.7 * 880);
    expect(tamNombre("x".repeat(400), v)).toBe(15);
  });

  it("un nombre corto no sale más grande que uno completo típico", () => {
    const v = { size: 60, w: 70, peso: 700 };
    const corto = tamNombre("Ana Ruiz", v);
    expect(corto).toBeLessThan(60);
    expect(corto).toBe(tamNombre("x".repeat(22), v));
    expect(tamNombre("María de la Luz Hernández Castañeda", v)).toBeLessThan(corto);
  });

  it("la letra en negrita ocupa más: se achica antes", () => {
    const nombre = "María Fernanda Gutiérrez Hernández";
    expect(tamNombre(nombre, { size: 34, w: 50, peso: 700 })).toBeLessThan(tamNombre(nombre, { size: 34, w: 50, peso: 400 }));
  });
});

describe("folios", () => {
  it("acepta KI-AAAA-NNNNNN y el folio de Tutor, normalizados como se guardan", () => {
    expect(normalizarFolio(" ki-2026-000123 ")).toBe("KI-2026-000123");
    expect(normalizarFolio("AB12CD34EF56AB78")).toBe("ab12cd34ef56ab78");
    expect(esFolio(normalizarFolio("AB12CD34EF56AB78"))).toBe(true);
    expect(esFolio(normalizarFolio("KI-2026-000123"))).toBe(true);
    expect(esFolio(normalizarFolio("hola"))).toBe(false);
    expect(esFolio(normalizarFolio("KI-26-1"))).toBe(false);
  });
});
