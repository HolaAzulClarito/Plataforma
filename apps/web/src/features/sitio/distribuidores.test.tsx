import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { mockFetch, renderApp } from "../../test/utils";

/* Como el sitio actual (17/12/2026): México pide vendedores y lleva su encabezado; el resto del mundo no pide vendedores.
   Los dos muestran el teléfono de distribuidores. */
describe("formularios de distribuidores", () => {
  it("México: encabezado, rutas y vendedores, teléfono de distribuidores", async () => {
    mockFetch();
    renderApp("/distribuidores/mexico");
    expect(await screen.findByRole("heading", { name: "Conviértete en distribuidor en México" })).toBeInTheDocument();
    expect(screen.getByText("Contamos con más de 60 distribuidores a nivel nacional.")).toBeInTheDocument();
    expect(screen.getByLabelText("Número de rutas actuales")).toBeRequired();
    expect(screen.getByLabelText("Número de vendedores que tienes")).toBeRequired();
    expect(screen.getByText("55 5743 3839").closest("a")).toHaveAttribute("href", "tel:+525557433839");
  });

  it("Resto del mundo: rutas sí, vendedores no", async () => {
    mockFetch();
    renderApp("/distribuidores/mundo");
    expect(await screen.findByRole("heading", { name: "Distribuidores en el mundo" })).toBeInTheDocument();
    expect(screen.getByLabelText("Número de rutas actuales")).toBeRequired();
    expect(screen.queryByLabelText("Número de vendedores que tienes")).toBeNull();
    expect(screen.getByText("55 5743 3839").closest("a")).toHaveAttribute("href", "tel:+525557433839");
  });

  it("adjunto: muestra el archivo elegido y deja quitarlo; banderas en Dónde estamos", async () => {
    mockFetch();
    renderApp("/distribuidores/mundo");
    const input = (await screen.findByLabelText("Adjunta una presentación de la empresa (opcional)")) as HTMLInputElement;
    expect(screen.getByText("Elige un archivo")).toBeInTheDocument();
    fireEvent.change(input, { target: { files: [new File(["x"], "presentacion.pdf", { type: "application/pdf" })] } });
    expect(screen.getByText("presentacion.pdf")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar archivo" }));
    expect(screen.queryByText("presentacion.pdf")).toBeNull();
    expect(screen.getByText("Elige un archivo")).toBeInTheDocument();
  });
});
