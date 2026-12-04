/* Ficha pública del producto (ADR-009): sin pestaña "Videos", con galería, descripción corta y descripción por secciones. */
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CatalogResponses } from "@kiron/shared";
import { CATALOG, PRODUCTS } from "../../test/fixtures";
import { mockFetch, renderApp } from "../../test/utils";

describe("ficha de producto", () => {
  it("solo tiene las pestañas Descripción y Ficha técnica", async () => {
    mockFetch();
    renderApp("/producto/kiroftal");
    const tabs = await screen.findByRole("tablist");
    expect(within(tabs).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Descripción", "Ficha técnica"]);
    expect(screen.queryByRole("tab", { name: "Videos" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reproducir video" })).toBeNull();
    /* Con una sola foto no hay miniaturas. */
    expect(screen.queryByRole("group", { name: "Fotos del producto" })).toBeNull();
  });

  it("muestra galería con miniaturas, descripción corta y secciones de la descripción completa", async () => {
    const product = { ...PRODUCTS[1]!, shortDesc: "Gotas oftálmicas para perros y gatos.", images: ["/img/p2-b.png", "/img/p2-c.png"], desc: "Uso veterinario.\n\n## Dosis\nUna gota cada 12 horas.\n<script>x</script>" };
    mockFetch({ ...CATALOG, "/api/productos/vibix": { product, related: [] } satisfies CatalogResponses["producto"] });
    renderApp("/producto/vibix");
    expect(await screen.findByRole("heading", { level: 1, name: "Vibix Oftálmico" })).toBeInTheDocument();
    expect(screen.getByText("Gotas oftálmicas para perros y gatos.")).toBeInTheDocument();

    const thumbs = screen.getByRole("group", { name: "Fotos del producto" });
    const buttons = within(thumbs).getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(buttons[2]!);
    expect(buttons[2]).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector(".pdp-gallery img")).toHaveAttribute("src", "/img/p2-c.png");

    const pane = document.getElementById("ppane-0")!;
    expect(within(pane).getByRole("heading", { level: 3, name: "Dosis" })).toBeInTheDocument();
    expect(within(pane).getByText(/Una gota cada 12 horas/)).toBeInTheDocument();
    /* El texto se pinta como texto: nada de HTML inyectado. */
    expect(pane.querySelector("script")).toBeNull();
  });
});
