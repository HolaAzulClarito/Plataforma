/* QA del 24/12/2026: la confirmación se abre encima del modal sin cerrarlo, el botón no permite doble envío, la guardia
   de cierre pide confirmación y el fondo queda bloqueado mientras hay un diálogo. */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/utils";
import { closeModal, openModal, protegerCierre, useModalState } from "../state/modal";
import { bloquearScroll } from "../lib/motion";
import { ModalHost } from "./Modal";
import { cerrarConfirmacion, ConfirmHost, confirmAction } from "./Confirmar";

function Hosts() {
  useModalState();
  return (
    <>
      <ModalHost />
      <ConfirmHost />
    </>
  );
}

afterEach(() => {
  act(() => {
    cerrarConfirmacion();
    closeModal();
  });
});

describe("Confirmación apilada", () => {
  it("se abre encima del modal y al confirmar el modal sigue abierto", async () => {
    renderWithProviders(<Hosts />);
    const onConfirm = vi.fn();
    act(() => openModal({ title: "Editar usuario", content: <p>Formulario</p> }));
    act(() => confirmAction({ title: "Quitar rol de administrador", message: "Seguro", confirm: "Quitar", tone: "danger", onConfirm }));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    const boton = screen.getByRole("button", { name: "Quitar" });
    expect(boton.className).toContain("danger");
    fireEvent.click(boton);
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Formulario")).toBeTruthy();
  });

  it("Escape cierra solo la confirmación de arriba", () => {
    renderWithProviders(<Hosts />);
    act(() => openModal({ title: "Detalle", content: <p>Detalle del alumno</p> }));
    act(() => confirmAction({ title: "Desactivar acceso", message: "x", confirm: "Desactivar", onConfirm: () => undefined }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByText("Detalle del alumno")).toBeTruthy();
  });

  it("el botón se deshabilita mientras corre la acción (sin doble envío)", async () => {
    renderWithProviders(<Hosts />);
    let terminar: () => void = () => undefined;
    const onConfirm = vi.fn(() => new Promise<void>((r) => (terminar = r)));
    act(() => confirmAction({ title: "Enviar", message: "x", confirm: "Enviar", onConfirm }));
    const boton = screen.getByRole("button", { name: "Enviar" }) as HTMLButtonElement;
    fireEvent.click(boton);
    expect(boton.disabled).toBe(true);
    fireEvent.click(boton);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await act(async () => terminar());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("Guardia de cierre", () => {
  it("con guardia, Escape pide confirmar y el modal sigue hasta confirmar", async () => {
    renderWithProviders(<Hosts />);
    act(() => openModal({ title: "Examen final", content: <p>Pregunta 1</p> }));
    protegerCierre(() => ({ title: "Salir del examen", message: "Se pierden tus respuestas", confirm: "Salir del examen" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    expect(screen.getByText("Pregunta 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salir del examen" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closeModal() desde el código ignora la guardia", () => {
    renderWithProviders(<Hosts />);
    act(() => openModal({ title: "Examen final", content: <p>Pregunta 1</p> }));
    protegerCierre(() => ({ title: "Salir", message: "x", confirm: "Salir" }));
    act(() => closeModal());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Bloqueo del fondo", () => {
  it("bloquea con el primer diálogo y libera con el último", () => {
    const html = document.documentElement;
    const a = bloquearScroll();
    const b = bloquearScroll();
    expect(html.style.overflow).toBe("hidden");
    a();
    a(); // liberar dos veces no cuenta doble
    expect(html.style.overflow).toBe("hidden");
    b();
    expect(html.style.overflow).toBe("");
  });

  it("un modal abierto bloquea el fondo", () => {
    renderWithProviders(<Hosts />);
    act(() => openModal({ title: "Hola", content: <p>x</p> }));
    expect(document.documentElement.style.overflow).toBe("hidden");
    act(() => closeModal());
    expect(document.documentElement.style.overflow).toBe("");
  });
});
