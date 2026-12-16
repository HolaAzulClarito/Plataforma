import { describe, expect, it } from "vitest";
import { CEDULA_RE, datosPendientes, normalizarCedula, normalizarNivel, normalizarTelefono, normalizarTexto } from "./perfil";

describe("datosPendientes", () => {
  it("pide nombre y teléfono solo si faltan (vacío o solo espacios cuenta como faltante)", () => {
    expect(datosPendientes({ nombre: null, telefono: null })).toEqual(["nombre", "telefono"]);
    expect(datosPendientes({ nombre: "  ", telefono: "5512345678" })).toEqual(["nombre"]);
    expect(datosPendientes({ nombre: "Ana López", telefono: "" })).toEqual(["telefono"]);
    expect(datosPendientes({ nombre: "Ana López", telefono: "5512345678" })).toEqual([]);
  });
});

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

describe("normalizarTelefono", () => {
  it("quita espacios, guiones, puntos y paréntesis y acepta 10 a 15 dígitos con + opcional", () => {
    expect(normalizarTelefono("(55) 0000-0001")).toBe("5500000001");
    expect(normalizarTelefono("+52 55 0000 0001")).toBe("+525500000001");
    expect(normalizarTelefono("55.0000.0001")).toBe("5500000001");
  });
  it("vacío o null es null; corto, largo o con letras es inválido", () => {
    expect(normalizarTelefono("")).toBeNull();
    expect(normalizarTelefono(null)).toBeNull();
    expect(normalizarTelefono("12345")).toBe("invalido");
    expect(normalizarTelefono("1234567890123456")).toBe("invalido");
    expect(normalizarTelefono("55 0000 000a")).toBe("invalido");
    expect(normalizarTelefono("55+0000000001")).toBe("invalido");
  });
});
