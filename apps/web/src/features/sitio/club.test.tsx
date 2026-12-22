/* Club MVZ, página pública (/club): lee las reglas y premios del administrador y, con sesión de médico, el saldo. */
import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ClubReward, ClubRule } from "@kiron/shared";
import { session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { mockApi } from "../academia/testing";

const REGLAS: ClubRule[] = [
  { id: "cedula", nombre: "Verificar tu cédula", puntos: 200, frecuencia: "Una sola vez" },
  { id: "leccion", nombre: "Completar una lección", puntos: 20, frecuencia: "Por lección" },
];
const PREMIOS: ClubReward[] = [
  { id: "promo", nombre: "Promoción en un producto", puntos: 3000, icono: "gift" },
  { id: "vip", nombre: "Lugar preferente en webinar", puntos: 500, icono: "video" },
  { id: "pausado", nombre: "Premio pausado", puntos: 100, icono: "gift", activo: false },
  { id: "viejo", nombre: "Premio vencido", puntos: 200, icono: "gift", venceEl: "2020-01-01" },
];

describe("Club MVZ (/club)", () => {
  it("visitante: reglas y premios vigentes del administrador, ordenados por puntos, y botón para crear cuenta", async () => {
    mockApi({ "/api/club/reglas": REGLAS, "/api/club/premios": PREMIOS });
    renderApp("/club");
    expect(await screen.findByRole("heading", { level: 1, name: "Tu actualización médica también suma" })).toBeInTheDocument();
    expect(await screen.findByText("Verificar tu cédula", { selector: "b" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent).filter((x) => x && !/^(Crea|Aprende|Canjea)/.test(x))).toEqual([
      "Lugar preferente en webinar",
      "Promoción en un producto",
    ]);
    expect(screen.queryByText("Premio pausado")).not.toBeInTheDocument();
    expect(screen.queryByText("Premio vencido")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Crear mi cuenta/ }).length).toBeGreaterThan(0);
    expect(within(screen.getByRole("navigation", { name: "Principal" })).getByRole("link", { name: "Club MVZ" })).toHaveAttribute("href", "/club");
  });

  it("médico: la tarjeta muestra su saldo y cuánto le falta para el siguiente premio", async () => {
    act(() => session.login("mvz"));
    mockApi({
      "/api/club/reglas": REGLAS,
      "/api/club/premios": PREMIOS,
      "/api/me/puntos": { saldo: 1240, canjeados: [], movimientos: [] },
      "/api/sesion": { rol: "mvz", usuario: { name: "Dra. Laura Méndez", email: "laura@ejemplo.mx", initials: "LM" }, puntos: 1240 },
    });
    renderApp("/club");
    const tarjeta = await screen.findByRole("group", { name: "Tarjeta de socio del Club MVZ" });
    expect(await within(tarjeta).findByText("1,240")).toBeInTheDocument();
    expect(tarjeta).toHaveTextContent("Te faltan 1,760 para Promoción en un producto");
    expect(screen.getAllByRole("link", { name: /Ir a mi Club/ })[0]).toHaveAttribute("href", "/panel/club");
  });
});
