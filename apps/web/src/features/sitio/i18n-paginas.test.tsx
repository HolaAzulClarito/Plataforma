import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { clearMissing, getMissing } from "../../i18n";
import { session } from "../../state/session";
import { CATALOG } from "../../test/fixtures";
import { mockFetch, renderApp } from "../../test/utils";

const ROUTES = [
  "/",
  "/productos",
  "/productos?q=zzz",
  "/productos?cat=Oftálmicos",
  "/producto/kiroftal",
  "/producto/no-existe",
  "/representantes",
  "/distribuidores/mexico",
  "/distribuidores/mundo",
  "/videoteca",
  "/videoteca?tab=tutoriales",
  "/videoteca?tab=cursos",
  "/videoteca?tab=webinars",
  "/recetas-cuantificadas",
  "/farmacovigilancia",
  "/legal/privacidad",
  "/legal/condiciones",
  "/ruta-que-no-existe",
];

const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));

describe("sitio público en inglés", () => {
  it("todas las páginas tienen traducción para sus textos fijos", async () => {
    const missing = new Set<string>();
    for (const path of ROUTES) {
      session.reset();
      session.setLang("en");
      clearMissing();
      mockFetch();
      const { unmount } = renderApp(path);
      await settle();
      getMissing().forEach((m) => missing.add(`${m}  (${path})`));
      unmount();
    }
    expect([...missing]).toEqual([]);
  }, 30_000);

  it("los modales de inicio de sesión y ficha técnica tienen traducción", async () => {
    session.setLang("en");
    mockFetch();
    clearMissing();
    renderApp("/producto/kiroftal");
    await screen.findByRole("heading", { level: 1, name: "KirOftal Gotas" });
    fireEvent.click(screen.getAllByRole("button", { name: /Sign in/ })[0]!);
    fireEvent.click(screen.getByRole("tab", { name: "Create account" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    act(() => session.login("mvz"));
    fireEvent.click(screen.getByRole("button", { name: /Product data sheet/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(getMissing()).toEqual([]);
  });

  it("el registro al webinar confirma con un modal traducido", async () => {
    session.setLang("en");
    session.login("mvz");
    /* El registro ahora va a la API (POST /api/me/webinars/proximo/registro) y el modal aparece al responder. */
    mockFetch({ ...CATALOG, "/api/me/webinars/proximo/registro": { slug: "proximo", registrado: true, asistio: false, youtube: null, puntos: 0, constancia: null, asistenciaDisponible: true } });
    clearMissing();
    renderApp("/");
    await settle();
    fireEvent.click(screen.getAllByRole("button", { name: /Register/ })[0]!);
    expect(await screen.findByRole("dialog", { name: "Registration confirmed" })).toBeInTheDocument();
    expect(getMissing()).toEqual([]);
  });
});

describe("Representantes", () => {
  it("filtra por estado o ciudad sin importar acentos y ofrece el contacto nacional si no hay zona", async () => {
    mockFetch(CATALOG);
    session.setLang("en");
    clearMissing();
    renderApp("/representantes");
    await screen.findByText("Persona Ejemplo");
    const buscar = screen.getByPlaceholderText("Search your state or city");
    fireEvent.change(buscar, { target: { value: "nuevo leon" } });
    expect(screen.getByText("Persona Ejemplo")).toBeTruthy();
    fireEvent.change(buscar, { target: { value: "Tijuana" } });
    expect(screen.getByText("Persona Ejemplo")).toBeTruthy();
    expect(screen.getByText("Tijuana · Baja California")).toBeTruthy();
    fireEvent.change(buscar, { target: { value: "Jalisco" } });
    expect(screen.queryByText("Persona Ejemplo")).toBeNull();
    expect(screen.getByText(/couldn't find a zone for that state or city/)).toBeTruthy();
    expect(screen.getByText("Contacto Ejemplo")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View all zones" }));
    expect(screen.getByText("Persona Ejemplo")).toBeTruthy();
    expect(getMissing()).toEqual([]);
  });
});
