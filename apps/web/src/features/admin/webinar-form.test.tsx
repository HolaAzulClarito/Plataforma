import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { AdminWebinar } from "@kiron/shared";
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

describe("lista de webinars: pestañas y filtro", () => {
  const fila = (slug: string, titulo: string, inicio: string, publicado: boolean): AdminWebinar => ({
    slug,
    titulo,
    subtitulo: "",
    tituloEn: titulo,
    subtituloEn: "",
    grado: "MVZ",
    ponente: "Ponente de ejemplo",
    inicio,
    fecha: inicio.slice(0, 10).split("-").reverse().join("/"),
    hora: "20:00",
    duracion: 90,
    umbral: 45,
    flyer: null,
    modo: "facebook",
    publicado,
    servidor: "",
    clave: "",
    youtube: "",
    grabacion: "",
    zoom: "",
    facebook: "",
    landing: `https://kiron-plataforma.vercel.app/webinar/${slug}`,
    estado: publicado ? (inicio < "2050" ? "concluido" : "programado") : "borrador",
    registrados: 0,
    asistentes: null,
  });
  const LISTA = {
    nuevos: [
      fila("futuro-publicado", "Futuro publicado", "2099-12-15T20:00:00-06:00", true),
      fila("futuro-borrador", "Futuro en borrador", "2099-12-20T20:00:00-06:00", false),
      fila("pasado-viejo", "Pasado viejo", "2020-01-15T20:00:00-06:00", true),
      fila("pasado-reciente", "Pasado reciente", "2024-06-15T20:00:00-06:00", true),
    ],
    historial: [],
    cloudflare: false,
    landingBase: "https://kiron-plataforma.vercel.app/webinar/",
  };
  const titulos = () => screen.getAllByRole("row").slice(1).map((r) => r.querySelector("b")?.textContent);

  it("Próximos muestra solo los que no han pasado; Publicados y Borradores filtran", async () => {
    mockAdmin({ "/api/admin/webinars": LISTA });
    session.login("admin");
    renderApp("/admin/webinars");
    expect(await screen.findByRole("tab", { name: /Próximos 2/ }, { timeout: 8000 })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /Pasados 2/ })).toBeInTheDocument();
    expect(titulos()).toEqual(["Futuro publicado", "Futuro en borrador"]);
    fireEvent.click(screen.getByRole("button", { name: "Borradores" }));
    expect(titulos()).toEqual(["Futuro en borrador"]);
    fireEvent.click(screen.getByRole("button", { name: "Publicados" }));
    expect(titulos()).toEqual(["Futuro publicado"]);
  }, 20_000);

  it("Pasados muestra los que ya terminaron, del más reciente al más antiguo", async () => {
    mockAdmin({ "/api/admin/webinars": LISTA });
    session.login("admin");
    renderApp("/admin/webinars");
    fireEvent.click(await screen.findByRole("tab", { name: /Pasados/ }, { timeout: 8000 }));
    expect(titulos()).toEqual(["Pasado reciente", "Pasado viejo"]);
    fireEvent.click(screen.getByRole("button", { name: "Borradores" }));
    expect(screen.getByText("No hay webinars con este filtro.")).toBeInTheDocument();
  }, 20_000);
});
