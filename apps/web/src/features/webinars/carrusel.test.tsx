/* Carrusel de próximos webinars en el panel del médico: solo los más próximos, de uno en uno, con el flyer completo. */
import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { MyCoursesResponse, WebinarSummary } from "@kiron/shared";
import { session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { mockApi } from "../academia/testing";
import { CARRUSEL_MAX, proximosDe } from "./Carrusel";

const w = (slug: string, titulo: string, inicio: string, flyer: string | null = `https://img.ficticio.test/${slug}.jpg`): WebinarSummary => ({
  slug,
  titulo,
  subtitulo: "",
  tituloEn: "",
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
  flyer,
  modo: "zoom",
  publicado: true,
  categoria: "",
  especie: null,
});
const CURSOS: MyCoursesResponse = { cursos: [], solicitudes: [] };
const panel = (lista: WebinarSummary[], registrados: string[] = []) => {
  const rutas: Record<string, unknown> = { "/api/webinars": lista, "/api/me/cursos": CURSOS, "/api/me/constancias": [], "/api/me/puntos": { saldo: 0, canjeados: [], movimientos: [] }, "/api/club/premios": [] };
  for (const x of lista) rutas[`/api/me/webinars/${x.slug}`] = { slug: x.slug, registrado: registrados.includes(x.slug), asistio: false, youtube: null, puntos: 0, constancia: null, asistenciaDisponible: false };
  mockApi(rutas);
  renderApp("/panel");
};

describe("carrusel de próximos webinars", () => {
  it("solo los más próximos, del más cercano al más lejano; nada concluido", () => {
    const lista = [
      w("c", "C", "2099-12-20T20:00:00-06:00"),
      w("pasado", "Pasado", "2020-01-01T20:00:00-06:00"),
      ...Array.from({ length: 6 }, (_, i) => w(`x${i}`, `X${i}`, `2100-01-0${i + 1}T20:00:00-06:00`)),
      w("a", "A", "2099-12-10T20:00:00-06:00"),
    ];
    const r = proximosDe(lista);
    expect(r).toHaveLength(CARRUSEL_MAX);
    expect(r.map((x) => x.slug)).toEqual(["a", "c", "x0", "x1", "x2"]);
  });

  it("muestra uno a la vez con el flyer completo y avanza con las flechas y los puntos", async () => {
    act(() => session.login("mvz"));
    panel([w("a", "Dermatitis", "2099-12-10T20:00:00-06:00"), w("b", "Otitis", "2099-12-20T20:00:00-06:00")], ["b"]);
    const car = await screen.findByRole("region", { name: "Próximos webinars" });
    const [s1, s2] = within(car).getAllByRole("group", { hidden: true });
    expect(s1).toHaveAttribute("aria-hidden", "false");
    expect(s2).toHaveAttribute("aria-hidden", "true");
    expect(within(s1!).getByRole("img", { name: "Flyer del webinar: Dermatitis" })).toHaveAttribute("src", "https://img.ficticio.test/a.jpg");
    expect(within(s1!).getByRole("link", { name: /Ver y registrarme/ })).toHaveAttribute("href", "/webinar/a");

    fireEvent.click(within(car).getByRole("button", { name: "Ver el webinar siguiente" }));
    expect(s1).toHaveAttribute("aria-hidden", "true");
    expect(s2).toHaveAttribute("aria-hidden", "false");
    expect(await within(s2!).findByRole("link", { name: /Ya estás registrado/ })).toHaveAttribute("href", "/webinar/b");

    fireEvent.click(within(car).getByRole("button", { name: "Ir al webinar 1" }));
    expect(s1).toHaveAttribute("aria-hidden", "false");
    fireEvent.click(within(car).getByRole("button", { name: "Ver el webinar anterior" }));
    expect(s2).toHaveAttribute("aria-hidden", "false");
  });

  it("con un solo webinar no hay flechas; sin flyer, portada con el título", async () => {
    act(() => session.login("mvz"));
    panel([w("a", "Dermatitis", "2099-12-10T20:00:00-06:00", null)]);
    const car = await screen.findByRole("region", { name: "Próximos webinars" });
    expect(within(car).queryByRole("button", { name: "Ver el webinar siguiente" })).not.toBeInTheDocument();
    expect(within(car).getByRole("heading", { name: "Dermatitis", level: 3 })).toBeInTheDocument();
  });

  it("sin webinars programados muestra un aviso en lugar del carrusel", async () => {
    act(() => session.login("mvz"));
    panel([]);
    expect(await screen.findByText(/Por ahora no hay webinars próximos/)).toBeInTheDocument();
  });
});
