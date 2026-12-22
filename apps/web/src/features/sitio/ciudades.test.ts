import { describe, expect, it } from "vitest";
import { ciudadEncontrada, zonaCoincide } from "./ciudades";

/* Textos de zona tal como vienen de los datos reales de representantes. */
const CENTRO = "Ciudad de México, Área Metropolitana, Toluca, Morelos, Guerrero, Hidalgo, Querétaro, Guanajuato y San Luis Potosí";
const NORTE = "Nuevo León, Sonora, Baja California, Baja California Sur y Chihuahua";
const SUR = "Península de Yucatán, Puebla, Tlaxcala, Veracruz, Tabasco, Chiapas y Oaxaca";
const OCCIDENTE = "Jalisco, Nayarit, Colima, Sinaloa, Sonora, Durango, Aguascalientes y Michoacán";

describe("búsqueda de representantes por estado o ciudad", () => {
  it("por estado, sin acentos ni mayúsculas", () => {
    expect(zonaCoincide(NORTE, "nuevo leon")).toBe(true);
    expect(zonaCoincide(SUR, "nuevo leon")).toBe(false);
  });

  it("por ciudad: la traduce a su estado o a la región de la zona", () => {
    expect(zonaCoincide(SUR, "Cancún")).toBe(true);
    expect(zonaCoincide(CENTRO, "Cancún")).toBe(false);
    expect(zonaCoincide(OCCIDENTE, "guadalajara")).toBe(true);
    expect(zonaCoincide(NORTE, "Monterrey")).toBe(true);
    expect(zonaCoincide(CENTRO, "Naucalpan")).toBe(true);
    expect(zonaCoincide(CENTRO, "Coyoacán")).toBe(true);
    expect(zonaCoincide(SUR, "Mérida")).toBe(true);
  });

  it("sin búsqueda todas coinciden; menos de 3 letras solo busca en el texto de la zona", () => {
    expect(zonaCoincide(SUR, "")).toBe(true);
    expect(zonaCoincide(NORTE, "ca")).toBe(true);
    expect(zonaCoincide(SUR, "me")).toBe(false);
  });

  it("muestra la ciudad y su estado cuando la escriben completa y es única", () => {
    expect(ciudadEncontrada("cancun")).toBe("Cancún · Quintana Roo");
    expect(ciudadEncontrada("Guadalupe")).toBeNull();
    expect(ciudadEncontrada("Puebla")).toBeNull();
    expect(ciudadEncontrada("Canc")).toBeNull();
  });
});
