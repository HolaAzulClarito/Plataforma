import { describe, expect, it } from "vitest";
import { aplicarAviso, fusionarTramos, limitarTramos, restarTramos, resumenVista, segundosVistos, vistaSuficiente } from "./webinar-vista";

describe("vista medida de la grabación", () => {
  it("fusiona tramos encimados o contiguos y descarta los inválidos", () => {
    expect(fusionarTramos([[10, 20], [0, 5], [5, 8], [15, 30], [40, 40], [50, 45], [Number.NaN, 3]])).toEqual([[0, 8], [10, 30]]);
    expect(segundosVistos([[0, 10], [5, 15]])).toBe(15);
  });

  it("resta lo ya visto y limita lo nuevo en orden", () => {
    expect(restarTramos([[0, 100]], [[10, 20], [50, 60]])).toEqual([[0, 10], [20, 50], [60, 100]]);
    expect(restarTramos([[10, 20]], [[0, 30]])).toEqual([]);
    expect(limitarTramos([[0, 10], [20, 50]], 25)).toEqual([[0, 10], [20, 35]]);
  });

  it("85 % de la duración, ni un segundo menos", () => {
    expect(vistaSuficiente(3059, 3600)).toBe(false);
    expect(vistaSuficiente(3060, 3600)).toBe(true);
    expect(vistaSuficiente(10, 0)).toBe(false);
    expect(resumenVista(1800, 3600)).toEqual({ segundos: 1800, duracion: 3600, porcentaje: 50, suficiente: false });
  });

  it("un aviso solo suma el tiempo real transcurrido; antes de 10 s no guarda nada", () => {
    const t0 = 1_000_000;
    const a = aplicarAviso(null, { tramos: [[0, 3600]], duracion: 3600 }, t0)!;
    /* Primer aviso: margen de 20 s × 1.1 + 2. */
    expect(segundosVistos(a.tramos)).toBe(24);
    expect(aplicarAviso(a, { tramos: [[0, 3600]], duracion: 3600 }, t0 + 9_000)).toBeNull();
    const b = aplicarAviso(a, { tramos: [[0, 3600]], duracion: 60 }, t0 + 20_000)!;
    expect(b.duracion).toBe(3600);
    expect(segundosVistos(b.tramos)).toBe(24 + 24);
    /* Tras una pausa larga, como máximo 120 s por aviso. */
    expect(segundosVistos(aplicarAviso(b, { tramos: [[0, 3600]], duracion: 3600 }, t0 + 3_600_000)!.tramos)).toBe(48 + 120);
    /* Repetir lo ya visto no suma. */
    expect(segundosVistos(aplicarAviso(b, { tramos: [[0, 48]], duracion: 3600 }, t0 + 60_000)!.tramos)).toBe(48);
  });
});
