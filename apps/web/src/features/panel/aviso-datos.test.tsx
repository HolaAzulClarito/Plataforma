import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { aplicarSesion, resetCuenta } from "../../state/cuenta";
import { AvisoDatos } from "./AvisoDatos";

const ver = () =>
  render(
    <MemoryRouter>
      <AvisoDatos />
    </MemoryRouter>,
  );

afterEach(() => {
  resetCuenta();
  sessionStorage.clear();
});

describe("Aviso para actualizar datos", () => {
  it("si faltan nombre y teléfono lo dice y lleva a Mi perfil", () => {
    act(() => aplicarSesion({ rol: "mvz", perfilCompleto: false, nombre: null, pendientes: ["nombre", "telefono"] }));
    ver();
    expect(screen.getByText("Falta tu nombre y tu teléfono")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Actualizar mis datos/ })).toHaveAttribute("href", "/panel/perfil");
  });

  it("sin datos pendientes no muestra nada", () => {
    act(() => aplicarSesion({ rol: "mvz", perfilCompleto: true, nombre: "Ana López" }));
    const { container } = ver();
    expect(container).toBeEmptyDOMElement();
  });

  it("se cierra durante la sesión y vuelve a salir si cambia lo que falta", () => {
    act(() => aplicarSesion({ rol: "mvz", perfilCompleto: true, nombre: null, pendientes: ["nombre", "telefono"] }));
    const { container, rerender } = ver();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    expect(container).toBeEmptyDOMElement();
    act(() => aplicarSesion({ rol: "mvz", perfilCompleto: true, nombre: "Ana López", pendientes: ["telefono"] }));
    rerender(
      <MemoryRouter>
        <AvisoDatos />
      </MemoryRouter>,
    );
    expect(screen.getByText("Falta tu teléfono")).toBeInTheDocument();
  });
});
