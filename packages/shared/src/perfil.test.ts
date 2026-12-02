import { describe, expect, it } from "vitest";
import { CEDULA_RE, normalizarCedula, normalizarNivel, normalizarTexto } from "./perfil";

describe("normalizarNivel", () => {
  it("reconoce las variantes de médico veterinario sin importar acentos, mayúsculas, puntos ni espacios", () => {
    for (const t of ["MVZ", "M.V.Z.", " mvz ", "Médico", "medico", "Médico Veterinario", "MÉDICO   VETERINARIO"]) {
      expect(normalizarNivel(t).nivel, t).toBe("medico_veterinario");
    }
  });

  it("estudiante", () => {
    expect(normalizarNivel("Estudiante")).toEqual({ nivel: "estudiante", ocupacionOriginal: "Estudiante" });
  });

  it("vacío o nulo es sin_dato y no guarda texto original", () => {
    for (const t of ["", "   ", null, undefined]) expect(normalizarNivel(t)).toEqual({ nivel: "sin_dato", ocupacionOriginal: null });
  });

  it("cualquier otro texto es otro y conserva el original", () => {
    expect(normalizarNivel("  Técnico   en laboratorio ")).toEqual({ nivel: "otro", ocupacionOriginal: "Técnico en laboratorio" });
    /* Solo coincidencias exactas: un texto que contiene una variante no se clasifica por adivinanza. */
    expect(normalizarNivel("Estudiante de medicina humana").nivel).toBe("otro");
  });

  it("las variantes se pueden cambiar sin tocar la función", () => {
    expect(normalizarNivel("pasante", { medico_veterinario: [], estudiante: ["pasante"] }).nivel).toBe("estudiante");
    expect(normalizarNivel("MVZ", { medico_veterinario: [], estudiante: [] }).nivel).toBe("otro");
  });

  it("normalizarTexto", () => {
    expect(normalizarTexto("  Médico   Veterinario. ")).toBe("medico veterinario");
  });
});

describe("Cédula profesional", () => {
  it("acepta solo dígitos, de 1 a 8", () => {
    for (const c of ["1234567", "12345678", "654321"]) expect(CEDULA_RE.test(c), c).toBe(true);
    for (const c of ["123456789", "12a4567", "", "CED1234"]) expect(CEDULA_RE.test(c), c).toBe(false);
  });

  it("es opcional y tolera espacios o guiones al capturar", () => {
    expect(normalizarCedula("")).toBeNull();
    expect(normalizarCedula(null)).toBeNull();
    expect(normalizarCedula(" 1234 567 ")).toBe("1234567");
    expect(normalizarCedula("12-34-5678")).toBe("12345678");
    expect(normalizarCedula("123456789")).toBe("invalida");
    expect(normalizarCedula("abc")).toBe("invalida");
  });
});
