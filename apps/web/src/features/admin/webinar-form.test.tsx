import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { mockAdmin } from "./testing";

/* 09/12/2026: la asistencia no se mide (todo registrado recibe constancia) y un evento en vivo no pide la grabación. */
describe("formulario de nuevo webinar", () => {
  const abrir = async () => {
    mockAdmin({ "/api/admin/webinars": { nuevos: [], historial: [], cloudflare: false, landingBase: "https://kiron-plataforma.vercel.app/webinar/" } });
    session.login("admin");
    renderApp("/admin/webinars");
    const nuevo = await screen.findByRole("button", { name: /Nuevo webinar/ }, { timeout: 8000 });
    await waitFor(() => expect(nuevo).toBeEnabled(), { timeout: 8000 });
    fireEvent.click(nuevo);
  };

  it("en vivo: sin liga de Facebook (va la página oficial), sin minutos de asistencia ni grabación", async () => {
    await abrir();
    expect(await screen.findByRole("radio", { name: /Grabación de un webinar pasado/ })).toBeInTheDocument();
    expect(screen.queryByLabelText("Liga de la transmisión en Facebook")).not.toBeInTheDocument();
    expect(screen.queryByText("4. Transmisión en Facebook Live")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Minutos para contar asistencia")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Grabación en YouTube (opcional)")).not.toBeInTheDocument();
    expect(screen.queryByText(/recibe asistencia, constancia y puntos/)).not.toBeInTheDocument();
  }, 20_000);

  it("grabación de un webinar pasado: pide el enlace de YouTube", async () => {
    await abrir();
    fireEvent.click(await screen.findByRole("radio", { name: /Grabación de un webinar pasado/ }, { timeout: 8000 }));
    expect(screen.getByLabelText("Enlace de la grabación en YouTube")).toBeInTheDocument();
    expect(screen.queryByLabelText("Liga de la transmisión en Facebook")).not.toBeInTheDocument();
  }, 20_000);
});
