/* Academia: próximos webinars (eventos) y webinars anteriores (grabaciones solo para médicos con sesión). */
import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WebinarGrabacion, WebinarSummary } from "@kiron/shared";
import { session } from "../../state/session";
import { CATALOG } from "../../test/fixtures";
import { mockFetch, renderApp } from "../../test/utils";
import { CARRUSEL_INTERVALO } from "./Carrusel";

const resumen = (slug: string, titulo: string, inicio: string): WebinarSummary => ({
  slug,
  titulo,
  subtitulo: "",
  tituloEn: `${titulo} EN`,
  subtituloEn: "",
  descripcion: "",
  descripcionEn: "",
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
  categoria: "",
  especie: null,
});
const OTRO = resumen("otitis", "Otitis externa", "2099-12-20T20:00:00-06:00");
const PASADO = resumen("pasado", "Webinar sin video", "2020-01-10T20:00:00-06:00");
const GRAB: WebinarGrabacion = { ...resumen("dermatitis", "Dermatitis atópica", "2026-10-15T20:00:00-06:00"), fecha: "15/10/2026", video: "zyxwvutsrqp" };

describe("academia: webinars", () => {
  it("próximos: carrusel con los eventos programados (no los concluidos), flechas y solo el botón Ver más", async () => {
    mockFetch({ ...CATALOG, "/api/webinars": [resumen("proximo", "Siguiente", "2099-12-15T20:00:00-06:00"), OTRO, PASADO] });
    renderApp("/academia?tab=webinars");
    const carrusel = await screen.findByRole("region", { name: "Próximos webinars" });
    const diapos = within(carrusel).getAllByRole("group", { hidden: true });
    expect(diapos).toHaveLength(2);
    expect(diapos[0]).toHaveAttribute("aria-hidden", "false");
    expect(diapos[1]).toHaveTextContent("Otitis externa");
    fireEvent.click(within(carrusel).getByRole("button", { name: "Ver el webinar siguiente" }));
    expect(diapos[1]).toHaveAttribute("aria-hidden", "false");
    expect(screen.queryByText("Webinar sin video")).not.toBeInTheDocument();
    expect(screen.queryByText("Más webinars programados")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ver más webinars próximos/ })).toHaveAttribute("href", "/academia/webinars/proximos");
  });

  it("próximos: el carrusel avanza solo, también con movimiento reducido", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockFetch({ ...CATALOG, "/api/webinars": [resumen("proximo", "Siguiente", "2099-12-15T20:00:00-06:00"), OTRO] });
      renderApp("/academia?tab=webinars");
      const carrusel = await screen.findByRole("region", { name: "Próximos webinars" });
      const diapos = within(carrusel).getAllByRole("group", { hidden: true });
      expect(diapos[0]).toHaveAttribute("aria-hidden", "false");
      /* Sin tocar nada: se avanza el reloj de intervalo en intervalo hasta que cambia (con carga, el primero puede
         llegar antes de que la lista termine de montar). */
      for (let i = 0; i < 3 && diapos[1]!.getAttribute("aria-hidden") !== "false"; i++)
        await act(async () => {
          await vi.advanceTimersByTimeAsync(CARRUSEL_INTERVALO + 50);
        });
      expect(diapos[1]).toHaveAttribute("aria-hidden", "false");
    } finally {
      vi.useRealTimers();
    }
  });

  it("anteriores: sin sesión pide iniciar sesión y no pide las grabaciones", async () => {
    const calls = mockFetch({ ...CATALOG, "/api/me/grabaciones": [GRAB] });
    renderApp("/academia?tab=webinars");
    expect(await screen.findByText("Grabaciones disponibles con sesión iniciada")).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes("/api/me/grabaciones"))).toBe(false);
  });

  it("anteriores: cada grabación lleva a su página solo con el video, sin recuadros debajo", async () => {
    act(() => session.login("mvz"));
    mockFetch({ ...CATALOG, "/api/webinars": [GRAB], "/api/me/inscripciones": [], "/api/me/grabaciones": [GRAB], "/api/me/webinars/dermatitis": { registrado: false } });
    renderApp("/academia?tab=webinars");
    const tarjeta = await screen.findByRole("link", { name: /Dermatitis atópica/ });
    expect(tarjeta).toHaveAttribute("href", "/webinar/dermatitis");
    fireEvent.click(tarjeta);
    const video = await screen.findByTitle("Grabación del webinar: Dermatitis atópica");
    expect(video).toHaveAttribute("src", expect.stringContaining("youtube-nocookie.com/embed/zyxwvutsrqp"));
    expect(screen.getByRole("heading", { level: 1, name: "Dermatitis atópica" })).toBeInTheDocument();
    expect(screen.queryByText("Grabación disponible")).toBeNull();
    expect(screen.queryByRole("link", { name: "Ver más grabaciones" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Acerca del webinar" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Detalles del evento" })).toBeNull();
    expect(screen.queryByText("Transmisión exclusiva para médicos veterinarios")).toBeNull();
  });

  it("anteriores: sin sesión, la página de la grabación pide iniciar sesión y no muestra el video", async () => {
    const calls = mockFetch({ ...CATALOG, "/api/webinars": [GRAB] });
    renderApp("/webinar/dermatitis");
    expect(await screen.findByText("Grabación disponible con sesión iniciada")).toBeInTheDocument();
    expect(screen.queryByTitle(/Grabación del webinar/)).not.toBeInTheDocument();
    expect(screen.queryByText("Transmisión exclusiva para médicos veterinarios")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Acerca del webinar" })).toBeNull();
    expect(calls.some((c) => c.url.includes("grabaciones"))).toBe(false);
  });

  it("anteriores: el admin con sesión también ve las grabaciones", async () => {
    act(() => session.login("admin"));
    const calls = mockFetch({ ...CATALOG, "/api/admin/grabaciones": [GRAB] });
    renderApp("/academia?tab=webinars");
    expect(await screen.findByRole("link", { name: /Dermatitis atópica/ })).toHaveAttribute("href", "/webinar/dermatitis");
    expect(calls.some((c) => c.url.includes("/api/me/grabaciones"))).toBe(false);
  });

  it("anteriores: sin grabaciones muestra un aviso", async () => {
    act(() => session.login("mvz"));
    mockFetch({ ...CATALOG, "/api/me/inscripciones": [], "/api/me/grabaciones": [] });
    renderApp("/academia?tab=webinars");
    expect(await screen.findByText(/Todavía no hay grabaciones/)).toBeInTheDocument();
  });
});

describe("Ver más", () => {
  it("cada sección de la Academia lleva a su página", async () => {
    act(() => session.login("mvz"));
    mockFetch({ ...CATALOG, "/api/webinars": [OTRO], "/api/me/inscripciones": [], "/api/me/grabaciones": [GRAB] });
    renderApp("/academia?tab=webinars");
    expect(await screen.findByRole("link", { name: /Ver más webinars próximos/ })).toHaveAttribute("href", "/academia/webinars/proximos");
    expect(await screen.findByRole("link", { name: /Ver más grabaciones/ })).toHaveAttribute("href", "/academia/webinars/anteriores");
  });

  it("la página de próximos busca por título o ponente, sin acentos", async () => {
    mockFetch({ ...CATALOG, "/api/webinars": [OTRO, resumen("nutricion", "Nutrición clínica", "2099-12-22T20:00:00-06:00")] });
    renderApp("/academia/webinars/proximos");
    await screen.findByRole("link", { name: /Otitis externa/ });
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar por título o ponente" }), { target: { value: "nutricion" } });
    expect(screen.queryByRole("link", { name: /Otitis externa/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Nutrición clínica/ })).toBeInTheDocument();
  });

  it("la página de anteriores pide sesión", async () => {
    mockFetch({ ...CATALOG, "/api/me/grabaciones": [GRAB] });
    renderApp("/academia/webinars/anteriores");
    expect(await screen.findByText("Grabaciones disponibles con sesión iniciada")).toBeInTheDocument();
  });

  it("anteriores: filtra por categoría, ponente y especie; 'perro' incluye los de perro y gato (K-20)", async () => {
    act(() => session.login("mvz"));
    const g = (slug: string, titulo: string, ponente: string, categoria: string, especie: WebinarGrabacion["especie"]): WebinarGrabacion => ({
      ...resumen(slug, titulo, "2026-10-15T20:00:00-06:00"),
      grado: "MVZ",
      ponente,
      categoria,
      especie,
      video: "zyxwvutsrqp",
    });
    const lista = [
      g("pulgas", "Control de pulgas", "Ana Ruiz", "Parasitología", "ambos"),
      g("otitis-felina", "Otitis felina", "Luis Mora", "Dermatología", "gato"),
      g("piel-canina", "Piel canina", "Ana Ruiz", "Dermatología", "perro"),
      g("sin-datos", "Sin clasificar", "Eva Paz", "", null),
    ];
    mockFetch({ ...CATALOG, "/api/me/grabaciones": lista });
    renderApp("/academia/webinars/anteriores");
    const titulos = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(await screen.findByText("Control de pulgas")).toBeInTheDocument();
    expect(screen.getByText("Parasitología · Perro y gato")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Categoría"), { target: { value: "Dermatología" } });
    expect(titulos()).toEqual(["Otitis felina", "Piel canina"]);
    fireEvent.change(screen.getByLabelText("Ponente"), { target: { value: "MVZ Ana Ruiz" } });
    expect(titulos()).toEqual(["Piel canina"]);

    fireEvent.click(screen.getByRole("button", { name: /Quitar filtros/ }));
    fireEvent.change(screen.getByLabelText("Especie"), { target: { value: "perro" } });
    expect(titulos()).toEqual(["Control de pulgas", "Piel canina"]);
    fireEvent.change(screen.getByLabelText("Especie"), { target: { value: "ambos" } });
    expect(titulos()).toEqual(["Control de pulgas"]);

    fireEvent.click(screen.getByRole("button", { name: /Quitar filtros/ }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar por título, ponente o categoría" }), { target: { value: "parasitologia" } });
    expect(await screen.findByText("Control de pulgas")).toBeInTheDocument();
    await vi.waitFor(() => expect(titulos()).toEqual(["Control de pulgas"]));
  });
});
