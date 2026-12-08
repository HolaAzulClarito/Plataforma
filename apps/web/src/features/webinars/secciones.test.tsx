/* Academia: próximos webinars (eventos) y webinars anteriores (grabaciones solo para médicos con sesión). */
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { WebinarGrabacion, WebinarSummary } from "@kiron/shared";
import { session } from "../../state/session";
import { CATALOG } from "../../test/fixtures";
import { mockFetch, renderApp } from "../../test/utils";

const resumen = (slug: string, titulo: string, inicio: string): WebinarSummary => ({
  slug,
  titulo,
  subtitulo: "",
  tituloEn: `${titulo} EN`,
  subtituloEn: "",
  grado: "Dra.",
  ponente: "Ponente Ficticia",
  inicio,
  fecha: "15/12/2099",
  hora: "20:00",
  duracion: 90,
  umbral: 45,
  flyer: null,
  modo: "youtube",
  publicado: true,
});
const OTRO = resumen("otitis", "Otitis externa", "2099-12-20T20:00:00-06:00");
const PASADO = resumen("pasado", "Webinar sin video", "2020-01-10T20:00:00-06:00");
const GRAB: WebinarGrabacion = { ...resumen("dermatitis", "Dermatitis atópica", "2026-10-15T20:00:00-06:00"), fecha: "15/10/2026", video: "zyxwvutsrqp" };

describe("academia: webinars", () => {
  it("próximos: lista los demás eventos programados, no los concluidos", async () => {
    mockFetch({ ...CATALOG, "/api/webinars": [resumen("proximo", "Siguiente", "2099-12-15T20:00:00-06:00"), OTRO, PASADO] });
    renderApp("/academia?tab=webinars");
    expect(await screen.findByRole("link", { name: /Otitis externa/ })).toHaveAttribute("href", "/webinar/otitis");
    expect(screen.queryByText("Webinar sin video")).not.toBeInTheDocument();
  });

  it("anteriores: sin sesión pide iniciar sesión y no pide las grabaciones", async () => {
    const calls = mockFetch({ ...CATALOG, "/api/me/grabaciones": [GRAB] });
    renderApp("/academia?tab=webinars");
    expect(await screen.findByText("Grabaciones exclusivas para médicos veterinarios")).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes("/api/me/grabaciones"))).toBe(false);
  });

  it("anteriores: el médico ve las grabaciones y las reproduce en el sitio", async () => {
    act(() => session.login("mvz"));
    mockFetch({ ...CATALOG, "/api/me/inscripciones": [], "/api/me/grabaciones": [GRAB] });
    renderApp("/academia?tab=webinars");
    fireEvent.click(await screen.findByRole("button", { name: /Dermatitis atópica/ }));
    const video = await screen.findByTitle("Grabación del webinar");
    expect(video).toHaveAttribute("src", expect.stringContaining("youtube-nocookie.com/embed/zyxwvutsrqp"));
  });

  it("anteriores: sin grabaciones muestra un aviso", async () => {
    act(() => session.login("mvz"));
    mockFetch({ ...CATALOG, "/api/me/inscripciones": [], "/api/me/grabaciones": [] });
    renderApp("/academia?tab=webinars");
    expect(await screen.findByText(/Todavía no hay grabaciones/)).toBeInTheDocument();
  });
});
