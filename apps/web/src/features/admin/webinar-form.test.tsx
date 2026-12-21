import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { AdminWebinar } from "@kiron/shared";
import { session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { mockAdmin, sent } from "./testing";

/* Alta en página propia con el diseño del editor de productos (09/12/2026). La asistencia no se mide, un evento en
   vivo no pide grabación y la liga de Facebook es la página oficial de Kirón (la pone la API). */
describe("editor de webinar", () => {
  const VACIA = { nuevos: [], historial: [], cloudflare: false, landingBase: "https://kiron-plataforma.vercel.app/webinar/" };
  const abrir = async (api: Record<string, unknown> = {}) => {
    mockAdmin({ "/api/admin/webinars": VACIA, ...api });
    session.login("admin");
    renderApp("/admin/webinars");
    fireEvent.click(await screen.findByRole("link", { name: /Nuevo webinar/ }, { timeout: 8000 }));
    await screen.findByRole("heading", { level: 1, name: "Añadir nuevo webinar" }, { timeout: 8000 });
  };

  it("Nuevo webinar abre la página: título, enlace permanente, cajas y barra lateral", async () => {
    await abrir();
    expect(screen.getByLabelText("Título en español")).toBeInTheDocument();
    expect(screen.getByLabelText("Dirección de la landing")).toBeInTheDocument();
    for (const caja of ["Datos del webinar", "Ponente", "Flyer del webinar", "Publicar", "Fecha y hora", "Registro"])
      expect(screen.getByRole("heading", { level: 2, name: caja })).toBeInTheDocument();
    expect(screen.queryByLabelText("Liga de la transmisión en Facebook")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Minutos para contar asistencia")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Enlace de la grabación en YouTube")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publicar" })).toBeInTheDocument();
  }, 20_000);

  it("el título arma el enlace permanente y la fecha muestra cuándo sale la constancia", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Título en español"), { target: { value: "Dermatitis atópica en perros" } });
    expect(screen.getByLabelText("Dirección de la landing")).toHaveValue("dermatitis-atopica-en-perros");
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2099-12-15" } });
    expect(screen.getByText("Constancia disponible desde el 16/12/2099 a las 8:00 a.m.")).toBeInTheDocument();
  }, 20_000);

  it("Grabación de un webinar pasado: pide el enlace de YouTube y quita la caja de Registro", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "grabacion" } });
    expect(screen.getByLabelText("Enlace de la grabación en YouTube")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Registro" })).not.toBeInTheDocument();
  }, 20_000);

  it("Borrador: el botón dice Guardar borrador y avisa lo que falta antes de guardar", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "borrador" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Escribe el título en español y en inglés.");
  }, 20_000);

  it("el grado del ponente es libre: pasa a mayúsculas y solo deja letras, puntos y espacios", async () => {
    await abrir();
    const grado = screen.getByLabelText("Grado del ponente");
    fireEvent.change(grado, { target: { value: "mv. msc-1" } });
    expect(grado).toHaveValue("MV. MSC");
    fireEvent.change(grado, { target: { value: "dra." } });
    expect(grado).toHaveValue("DRA.");
  }, 20_000);
});

describe("lista de webinars: pestañas y filtro", () => {
  const fila = (slug: string, titulo: string, inicio: string, publicado: boolean): AdminWebinar => ({
    slug,
    titulo,
    subtitulo: "",
    tituloEn: titulo,
    subtituloEn: "",
    descripcion: "",
    descripcionEn: "",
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
    categoria: "",
    especie: null,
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
    /* "Constancia" reemplaza a "Datos para el ponente" en la fila (10/12/2026). */
    expect(screen.getByRole("link", { name: "Constancia · Futuro publicado" })).toHaveAttribute("href", "/admin/constancias/webinars/de/futuro-publicado");
    expect(screen.queryByRole("button", { name: "Datos para el ponente" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Borradores" }));
    expect(titulos()).toEqual(["Futuro en borrador"]);
    fireEvent.click(screen.getByRole("button", { name: "Publicados" }));
    expect(titulos()).toEqual(["Futuro publicado"]);
  }, 20_000);

  it("Editar abre el editor con los datos del webinar y Actualizar guarda con PUT", async () => {
    const w = LISTA.nuevos[0]!;
    const calls = mockAdmin({ "/api/admin/webinars": LISTA, [`/api/admin/webinars/${w.slug}`]: () => w });
    session.login("admin");
    renderApp("/admin/webinars");
    const fila0 = (await screen.findByText("Futuro publicado", undefined, { timeout: 8000 })).closest("tr")!;
    fireEvent.click(within(fila0).getByRole("link", { name: /Editar/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Editar webinar" })).toBeInTheDocument();
    expect(screen.getByLabelText("Título en español")).toHaveValue("Futuro publicado");
    expect(screen.getByLabelText("Fecha")).toHaveValue("2099-12-15");
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(sent(calls, "PUT", `/api/admin/webinars/${w.slug}`)).toHaveLength(1));
    expect(sent(calls, "PUT", `/api/admin/webinars/${w.slug}`)[0]).toMatchObject({ titulo: "Futuro publicado", modo: "facebook", facebook: "", publicado: true });
  }, 20_000);

  it("Pasados muestra los que ya terminaron, del más reciente al más antiguo", async () => {
    mockAdmin({ "/api/admin/webinars": LISTA });
    session.login("admin");
    renderApp("/admin/webinars");
    fireEvent.click(await screen.findByRole("tab", { name: /Pasados/ }, { timeout: 8000 }));
    expect(titulos()).toEqual(["Pasado reciente", "Pasado viejo"]);
    /* Publicados / Borradores solo en Próximos (10/12/2026). */
    expect(screen.queryByRole("button", { name: "Borradores" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /Próximos/ }));
    expect(screen.getByRole("button", { name: "Borradores" })).toBeInTheDocument();
  }, 20_000);
});

describe("editor de webinar: idiomas y descripción", () => {
  const VACIA = { nuevos: [], historial: [], cloudflare: false, landingBase: "https://kiron-plataforma.vercel.app/webinar/" };

  it("las pastillas Español / Inglés cambian los campos y la descripción se manda en los dos idiomas", async () => {
    const calls = mockAdmin({ "/api/admin/webinars": () => VACIA });
    session.login("admin");
    renderApp("/admin/webinars/nuevo");
    await screen.findByRole("heading", { level: 1, name: "Añadir nuevo webinar" }, { timeout: 8000 });
    expect(screen.getByRole("tab", { name: "Español" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByLabelText("Título en inglés")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Título en español"), { target: { value: "Dermatitis atópica" } });
    fireEvent.change(screen.getByLabelText("Descripción (opcional)"), { target: { value: "Casos clínicos en perros." } });
    fireEvent.click(screen.getByRole("tab", { name: /Inglés/ }));
    fireEvent.change(screen.getByLabelText("Título en inglés"), { target: { value: "Atopic dermatitis" } });
    fireEvent.change(screen.getByLabelText("Descripción en inglés (opcional)"), { target: { value: "Clinical cases in dogs." } });
    fireEvent.change(screen.getByLabelText("Nombre del ponente"), { target: { value: "Ponente Ficticia" } });
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2099-12-15" } });
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(sent(calls, "POST", "/api/admin/webinars")).toHaveLength(1));
    expect(sent(calls, "POST", "/api/admin/webinars")[0]).toMatchObject({ descripcion: "Casos clínicos en perros.", descripcionEn: "Clinical cases in dogs." });
  }, 20_000);

  it("si falta el título en inglés, avisa y abre la pestaña Inglés", async () => {
    mockAdmin({ "/api/admin/webinars": VACIA });
    session.login("admin");
    renderApp("/admin/webinars/nuevo");
    await screen.findByRole("heading", { level: 1, name: "Añadir nuevo webinar" }, { timeout: 8000 });
    fireEvent.change(screen.getByLabelText("Título en español"), { target: { value: "Dermatitis atópica" } });
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Escribe el título en español y en inglés.");
    expect(screen.getByRole("tab", { name: /Inglés/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Título en inglés")).toBeInTheDocument();
  }, 20_000);

  it("Registro ya no muestra las líneas de Facebook ni de constancia", async () => {
    mockAdmin({ "/api/admin/webinars": VACIA });
    session.login("admin");
    renderApp("/admin/webinars/nuevo");
    await screen.findByRole("heading", { level: 1, name: "Añadir nuevo webinar" }, { timeout: 8000 });
    expect(screen.getByText("Solo médicos con sesión iniciada")).toBeInTheDocument();
    expect(screen.queryByText(/Transmisión en la página de Kirón/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Todo registrado recibe constancia/)).not.toBeInTheDocument();
  }, 20_000);
});
