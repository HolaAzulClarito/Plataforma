import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { session } from "../../state/session";
import { mockFetch, renderApp } from "../../test/utils";
import aviso from "./legal/aviso-privacidad.txt?raw";
import condiciones from "./legal/condiciones-uso.txt?raw";
import { bloquesLegales } from "./legal/bloques";

const plano = (s: string) => s.replace(/\s+/g, "");

describe("páginas legales", () => {
  it.each([
    ["aviso", aviso],
    ["condiciones", condiciones],
  ])("%s: los bloques conservan el texto íntegro", (_n, txt) => {
    expect(plano(bloquesLegales(txt).map((b) => (b.termino ?? "") + b.texto).join(""))).toBe(plano(txt));
  });

  it("privacidad y condiciones muestran sus secciones, sin aviso de texto provisional", async () => {
    mockFetch();
    const { unmount } = renderApp("/legal/privacidad");
    expect(await screen.findByRole("heading", { level: 2, name: "5. Derechos del usuario" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "5.2 Acceso, actualización y eliminación de los datos personales del usuario" })).toBeInTheDocument();
    expect(screen.queryByText(/Texto provisional/)).toBeNull();
    unmount();
    renderApp("/legal/condiciones");
    expect(await screen.findByRole("heading", { level: 2, name: "6. Resolución de conflictos" })).toBeInTheDocument();
  });

  it("en inglés avisa que el documento está en español", async () => {
    session.setLang("en");
    mockFetch();
    renderApp("/legal/privacidad");
    expect(await screen.findByText("This document is only available in Spanish.")).toBeInTheDocument();
  });
});
