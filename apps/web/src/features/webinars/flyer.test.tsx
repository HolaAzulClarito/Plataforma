/* Flyer completo sin recortar: la imagen principal lleva el texto alternativo y el fondo desenfocado queda oculto. */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Flyer } from "./Flyer";

describe("Flyer", () => {
  it("muestra la imagen completa y una copia desenfocada de fondo, oculta para lectores de pantalla", () => {
    const { container } = render(<Flyer className="marco" src="/img/flyer-cuadrado.png" alt="Flyer del webinar" />);
    expect(screen.getByRole("img", { name: "Flyer del webinar" })).toHaveClass("flyer-img");
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(container.querySelector(".flyer.marco .flyer-fondo")).toHaveAttribute("aria-hidden", "true");
  });

  it("ajustar: el marco toma la medida del flyer y no lleva fondo desenfocado", () => {
    const { container } = render(<Flyer src="/img/flyer-vertical.png" alt="Flyer" ajustar />);
    expect(container.querySelector(".flyer")).toHaveClass("flyer-ajustado");
    expect(container.querySelector(".flyer-fondo")).toBeNull();
  });
});
