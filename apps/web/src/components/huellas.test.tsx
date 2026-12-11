/* Animación de carga con tres huellitas (decisión del 11/12/2026). */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApiStatus } from "./ui";

describe("carga con huellitas", () => {
  it("mientras carga muestra tres huellitas al centro y anuncia «Cargando…» al lector de pantalla", () => {
    const { container } = render(<ApiStatus loading error={null} />);
    const estado = screen.getByRole("status");
    expect(estado).toHaveClass("huellas");
    expect(estado).toHaveTextContent("Cargando…");
    expect(container.querySelectorAll(".huellas i svg")).toHaveLength(3);
  });

  it("el error sigue igual y no muestra huellitas", () => {
    const { container } = render(<ApiStatus loading error="falló" />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(container.querySelector(".huellas")).toBeNull();
  });
});
