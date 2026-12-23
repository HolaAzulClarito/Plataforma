import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { MyWebinarStatus, WebinarSummary } from "@kiron/shared";
import { session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { mockApi, posts } from "../academia/testing";

const W: WebinarSummary = {
  slug: "proximo",
  titulo: "¿Antojo, hábito o problema?",
  subtitulo: "El misterio detrás de la coprofagia",
  tituloEn: "",
  subtituloEn: "",
  descripcion: "",
  descripcionEn: "",
  grado: "MVZ",
  ponente: "Ponente de ejemplo",
  inicio: "2099-12-15T20:00:00-06:00",
  fecha: "15/12/2099",
  hora: "20:00",
  duracion: 90,
  umbral: 45,
  flyer: null,
  modo: "cloudflare",
  publicado: true,
  categoria: "",
  especie: null,
};
const st = (over: Partial<MyWebinarStatus> = {}): MyWebinarStatus => ({ slug: "proximo", registrado: false, asistio: false, youtube: null, puntos: 0, constancia: null, asistenciaDisponible: true, ...over });

describe("landing del webinar", () => {
  it("registro con la API: el médico pasa a 'Ya estás registrado'", async () => {
    act(() => session.login("mvz"));
    let reg = false;
    const calls = mockApi({
      "/api/webinars": [W],
      "/api/me/webinars/proximo": () => st({ registrado: reg }),
      "/api/me/webinars/proximo/registro": () => {
        reg = true;
        return st({ registrado: true });
      },
    });
    renderApp("/webinar/proximo");
    fireEvent.click(await screen.findByRole("button", { name: /^Registrarme$/ }));
    expect(await screen.findByText("Ya estás registrado")).toBeInTheDocument();
    expect(posts(calls, "/api/me/webinars/proximo/registro")).toHaveLength(1);
    expect(screen.getByText("Registro confirmado")).toBeInTheDocument();
  });

  it("sala en vivo: la asistencia se registra en la API y suma los puntos que devuelve", async () => {
    act(() => session.login("mvz"));
    let att = false;
    const calls = mockApi({
      "/api/webinars": [W],
      "/api/me/webinars/proximo": () => st({ registrado: true, asistio: att }),
      "/api/me/webinars/proximo/asistencia": () => {
        att = true;
        return st({ registrado: true, asistio: true, puntos: 50 });
      },
    });
    renderApp("/webinar/proximo");
    fireEvent.click(await screen.findByRole("button", { name: "En vivo" }));
    fireEvent.click(await screen.findByRole("button", { name: "Simular 45 minutos vistos" }));
    await waitFor(() => expect(posts(calls, "/api/me/webinars/proximo/asistencia")).toHaveLength(1));
    expect(await screen.findByText("Asistencia registrada · +50 puntos Club MVZ")).toBeInTheDocument();
    expect(await screen.findByText("Tu asistencia quedó registrada · +50 puntos Club MVZ")).toBeInTheDocument();
  });

  it("sin sesión pide iniciar sesión para registrarse", async () => {
    mockApi({ "/api/webinars": [W] });
    renderApp("/webinar/proximo");
    fireEvent.click(await screen.findByRole("button", { name: /Registrarme al webinar/ }));
    expect(screen.getByRole("dialog", { name: "Tu cuenta de médico" })).toBeInTheDocument();
  });
});

describe("landing del webinar en Zoom", () => {
  const Z: WebinarSummary = { ...W, slug: "dermatitis", modo: "zoom", inicio: "2020-12-15T20:00:00-06:00", fecha: "15/12/2020" };
  const CONST = { folio: "KI-2026-000001", tipo: "webinar", ref: "dermatitis", titulo: Z.titulo, fecha: "15/12/2020", origen: "webinar" } as const;

  it("concluido: el registrado ve su constancia para descargar, sin sala en vivo", async () => {
    act(() => session.login("mvz"));
    mockApi({ "/api/webinars": [Z], "/api/me/webinars/dermatitis": () => ({ ...st({ registrado: true, constancia: CONST }), slug: "dermatitis" }) });
    renderApp("/webinar/dermatitis");
    expect(await screen.findByRole("button", { name: "Descargar constancia" })).toBeInTheDocument();
    expect(screen.getByText(/Tu constancia ya está en tu panel/)).toBeInTheDocument();
    expect(screen.queryByText("EN VIVO")).not.toBeInTheDocument();
  });

  it("registro tardío: sin grabación no hay invitación a registrarse", async () => {
    act(() => session.login("mvz"));
    mockApi({ "/api/webinars": [Z], "/api/me/grabaciones": [], "/api/me/webinars/dermatitis": () => ({ ...st(), slug: "dermatitis" }) });
    renderApp("/webinar/dermatitis");
    expect(await screen.findByText("Este webinar ya concluyó")).toBeInTheDocument();
    expect(screen.queryByText("¿No alcanzaste a registrarte?")).not.toBeInTheDocument();
  });

  it("registro tardío con grabación: se registra, el reproductor mide lo visto y al 85 % sale la constancia", async () => {
    act(() => session.login("mvz"));
    const G = { ...Z, modo: "youtube" as const };
    /* Reproductor de YouTube simulado: avanza 1 s por consulta; a 2x el sitio lo regresa a 1x. */
    let opciones: {
      events: { onReady: () => void; onStateChange: (e: { data: number }) => void; onPlaybackRateChange: (e: { data: number }) => void };
    } | null = null;
    let enganchado: unknown = null;
    let tiempo = 100;
    let velocidad = 1;
    const fijadas: number[] = [];
    window.YT = {
      Player: class {
        constructor(el: HTMLElement, o: typeof opciones) {
          opciones = o;
          enganchado = el;
          setTimeout(() => o!.events.onReady(), 0);
        }
        getCurrentTime = () => (tiempo += 1);
        getDuration = () => 3600;
        getPlaybackRate = () => velocidad;
        setPlaybackRate = (r: number) => {
          fijadas.push(r);
          velocidad = r;
        };
        getPlayerState = () => 1;
        destroy = () => undefined;
      } as never,
    };
    let estado: Partial<MyWebinarStatus> = {};
    const calls = mockApi({
      "/api/webinars": [G],
      "/api/me/grabaciones": [{ ...G, video: "abcdefghijk" }],
      "/api/me/webinars/dermatitis": () => ({ ...st(estado), slug: "dermatitis" }),
      "/api/me/webinars/dermatitis/registro": () => {
        estado = { registrado: true, tardio: true, vista: null };
        return { ...st(estado), slug: "dermatitis" };
      },
      "/api/me/webinars/dermatitis/vista": () => {
        estado = { registrado: true, tardio: true, vista: { segundos: 1440, duracion: 3600, porcentaje: 40, suficiente: false } };
        return { ...st(estado), slug: "dermatitis" };
      },
    });
    try {
      renderApp("/webinar/dermatitis");
      const video = await screen.findByTitle(/^Grabación del webinar/);
      expect(video).toHaveAttribute("src", expect.stringContaining("enablejsapi=1"));
      const lecturas = () => calls.filter((c) => c.url === "/api/me/webinars/dermatitis" && (c.init?.method ?? "GET") === "GET").length;
      const antes = lecturas();
      fireEvent.click(await screen.findByRole("button", { name: "Registrarme y ver la grabación" }));
      expect(await screen.findByText("Ve al menos el 85 % de la grabación para liberar tu constancia. Llevas 0 %.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Descargar constancia" })).not.toBeInTheDocument();
      /* Sin recargar: el registro usa su propia respuesta y la medición se engancha al mismo iframe. */
      expect(lecturas()).toBe(antes);
      await waitFor(() => expect(opciones).not.toBeNull());
      expect(enganchado).toBe(video);
      expect(screen.getByTitle(/^Grabación del webinar/)).toBe(video);
      /* Tres segundos de reproducción y una pausa: se manda lo visto. */
      await new Promise((r) => setTimeout(r, 3_200));
      act(() => opciones!.events.onStateChange({ data: 2 }));
      await waitFor(() => expect(posts(calls, "/api/me/webinars/dermatitis/vista")).toHaveLength(1));
      const aviso = posts(calls, "/api/me/webinars/dermatitis/vista")[0] as { tramos: [number, number][]; duracion: number };
      expect(aviso.duracion).toBe(3600);
      expect(aviso.tramos.length).toBe(1);
      expect(aviso.tramos[0]![1] - aviso.tramos[0]![0]).toBeGreaterThanOrEqual(1);
      expect(await screen.findByText("Ve al menos el 85 % de la grabación para liberar tu constancia. Llevas 40 %.")).toBeInTheDocument();
      /* 2x no se permite. */
      act(() => opciones!.events.onPlaybackRateChange({ data: 2 }));
      expect(fijadas).toContain(1);
      expect(await screen.findByText("Para tu constancia, la grabación se ve a velocidad normal.")).toBeInTheDocument();
    } finally {
      delete window.YT;
    }
  }, 15_000);

  it("registro tardío: con el 85 % visto y la constancia emitida, se descarga debajo del video", async () => {
    act(() => session.login("mvz"));
    const G = { ...Z, modo: "youtube" as const };
    mockApi({
      "/api/webinars": [G],
      "/api/me/grabaciones": [{ ...G, video: "abcdefghijk" }],
      "/api/me/webinars/dermatitis": () => ({
        ...st({ registrado: true, tardio: true, constancia: CONST, vista: { segundos: 3100, duracion: 3600, porcentaje: 86, suficiente: true } }),
        slug: "dermatitis",
      }),
    });
    renderApp("/webinar/dermatitis");
    expect(await screen.findByText("Gracias por registrarte. Tu constancia ya está en tu panel.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Descargar constancia" })).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("antes del evento: registrado, la liga de Zoom llega por correo", async () => {
    act(() => session.login("mvz"));
    const futuro = { ...Z, inicio: "2099-12-15T20:00:00-06:00", fecha: "15/12/2099" };
    mockApi({ "/api/webinars": [futuro], "/api/me/webinars/dermatitis": () => ({ ...st({ registrado: true }), slug: "dermatitis" }) });
    renderApp("/webinar/dermatitis");
    expect(await screen.findByText(/Entra con la liga de Zoom que te llegará a tu correo/)).toBeInTheDocument();
  });
});

describe("landing del webinar en Facebook Live", () => {
  const F: WebinarSummary = { ...W, slug: "coprofagia", modo: "facebook", inicio: "2099-12-15T20:00:00-06:00", fecha: "15/12/2099" };
  const LIGA = "https://www.facebook.com/kiron.laboratoriosoficial/";

  it("sin registro: avisa que es por Facebook Live y que la constancia sale al día siguiente", async () => {
    act(() => session.login("mvz"));
    mockApi({ "/api/webinars": [F], "/api/me/webinars/coprofagia": () => ({ ...st(), slug: "coprofagia" }) });
    renderApp("/webinar/coprofagia");
    expect(await screen.findByText(/Con tu registro verás aquí la liga/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Ver la transmisión en Facebook/ })).not.toBeInTheDocument();
  });

  it("registrado: ve el botón con la liga de la transmisión", async () => {
    act(() => session.login("mvz"));
    mockApi({ "/api/webinars": [F], "/api/me/webinars/coprofagia": () => ({ ...st({ registrado: true, transmision: LIGA }), slug: "coprofagia" }) });
    renderApp("/webinar/coprofagia");
    const liga = await screen.findByRole("link", { name: /Ver la transmisión en Facebook/ });
    expect(liga).toHaveAttribute("href", LIGA);
    expect(liga).toHaveAttribute("target", "_blank");
  });

  it("concluido antes de las 8:00 a.m. del día siguiente: la constancia aparece como pendiente", async () => {
    act(() => session.login("mvz"));
    const pasado = { ...F, inicio: "2020-12-15T20:00:00-06:00", fecha: "15/12/2020" };
    mockApi({
      "/api/webinars": [pasado],
      "/api/me/webinars/coprofagia": () => ({ ...st({ registrado: true, constanciaDesde: "2099-12-16T14:00:00.000Z" }), slug: "coprofagia" }),
    });
    renderApp("/webinar/coprofagia");
    expect(await screen.findByText(/Tu constancia estará disponible a partir del 16\/12\/2099 a las 8:00 a\.m\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Descargar constancia" })).not.toBeInTheDocument();
  });
});

describe("descripción en la landing", () => {
  it("muestra la descripción en párrafos, sin aviso de constancia ni botón de calendario", async () => {
    const F: WebinarSummary = { ...W, slug: "coprofagia", modo: "facebook", descripcion: "Primer párrafo.\n\nSegundo párrafo." };
    mockApi({ "/api/webinars": [F] });
    renderApp("/webinar/coprofagia");
    expect(await screen.findByRole("heading", { name: "Acerca del webinar" })).toBeInTheDocument();
    expect(screen.getByText("Primer párrafo.")).toBeInTheDocument();
    expect(screen.getByText("Segundo párrafo.")).toBeInTheDocument();
    expect(screen.queryByText(/Constancia de asistencia y \+50 puntos|Constancia para todos los registrados/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Agregar a mi calendario/ })).not.toBeInTheDocument();
  });

  it("las líneas con guion son viñetas y «Etiqueta: valor» resalta la etiqueta", async () => {
    const texto = "Entrada del webinar.\n\nTemas:\n- Diagnóstico\n- Tratamiento\n\nDirigido a: médicos veterinarios";
    const F: WebinarSummary = { ...W, slug: "coprofagia", modo: "facebook", descripcion: texto };
    mockApi({ "/api/webinars": [F] });
    renderApp("/webinar/coprofagia");
    const lista = await screen.findByRole("list");
    expect(Array.from(lista.querySelectorAll("li"), (li) => li.textContent)).toEqual(["Diagnóstico", "Tratamiento"]);
    expect(screen.getByText("Entrada del webinar.")).toHaveClass("wl-desc-lead");
    expect(screen.getByText("Dirigido a:").tagName).toBe("STRONG");
  });
});

describe("landing rediseñada", () => {
  it("encabezado con ruta, ponente, fecha, hora y duración; cuenta regresiva y detalles con horarios por país", async () => {
    act(() => session.login("mvz"));
    const F: WebinarSummary = { ...W, slug: "coprofagia", modo: "facebook" };
    mockApi({ "/api/webinars": [F], "/api/me/webinars/coprofagia": () => ({ ...st(), slug: "coprofagia" }) });
    renderApp("/webinar/coprofagia");
    const migas = await screen.findByRole("navigation", { name: "Ruta de navegación" });
    expect(migas).toHaveTextContent(W.titulo);
    expect(screen.getByRole("heading", { level: 1, name: W.titulo })).toBeInTheDocument();
    expect(screen.getByText(`${W.grado} ${W.ponente}`)).toBeInTheDocument();
    expect(screen.getByText("15/12/2099")).toBeInTheDocument();
    expect(screen.getByText("90 min")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Detalles del evento" })).toBeInTheDocument();
    expect(screen.getByText("Bolivia")).toBeInTheDocument();
    /* Sin descripción, un texto de respaldo. */
    expect(screen.getByText("Webinar gratuito, exclusivo para profesionales de la salud animal.")).toBeInTheDocument();
    /* Orden del encabezado: título, flyer y después ponente y datos. */
    const h1 = screen.getByRole("heading", { level: 1 });
    const media = document.querySelector(".wl-media")!;
    const barra = document.querySelector(".wl-barra")!;
    expect(h1.compareDocumentPosition(media) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(media.compareDocumentPosition(barra) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    /* El registro va en la barra lateral. */
    expect(screen.getByRole("button", { name: /Registrarme/ }).closest(".wl-lado")).not.toBeNull();
  });
});
