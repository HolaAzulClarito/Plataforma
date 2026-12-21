/* Sección Constancias del administrador (10/12/2026) y certificados del médico separados por grupo, sin "Origen". */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ConstanciasAdminPagina, Course, DisenoConstancia, MyCourse, OpcionConstancia } from "@kiron/shared";
import { clearMissing, getMissing } from "../../i18n";
import { session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { mockApi } from "../academia/testing";
import { COURSE_LIST, DASHBOARD, mockAdmin, sent, verifs } from "./testing";

const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));

const BASE = { "/api/admin/tablero": DASHBOARD, "/api/admin/cursos": COURSE_LIST, "/api/admin/medicos/verificaciones": verifs() };

const EMITIDAS_CURSOS: ConstanciasAdminPagina = {
  filas: [
    { folio: "ab12cd34ef56ab78", tipo: "diplomado", ref: "diplomado-inmunologia", titulo: "Diplomado de Inmunología", fecha: "10/06/2026", nombre: "Ana Ficticia López", correo: "ana@ficticio.test", diseno: "tutor_cb_1" },
    { folio: "KI-2026-000010", tipo: "curso", ref: "oftalmologia", titulo: "Oftalmología", fecha: "01/03/2026", nombre: null, correo: "beto@ficticio.test", diseno: null },
  ],
  total: 2,
  pagina: 1,
  porPagina: 50,
  demo: false,
};
const EMITIDAS_WEBINARS: ConstanciasAdminPagina = {
  filas: [{ folio: "KI-2026-000020", tipo: "webinar", ref: "dermatitis-atopica", titulo: "Dermatitis atópica", fecha: "10/12/2026", nombre: "Ana Ficticia López", correo: "ana@ficticio.test", diseno: null }],
  total: 1,
  pagina: 1,
  porPagina: 50,
  demo: false,
};
const OPC_CURSOS: OpcionConstancia[] = [
  { ref: "diplomado-inmunologia", titulo: "Diplomado de Inmunología", emitidas: 1, diseno: "tutor_cb_1" },
  { ref: "oftalmologia", titulo: "Oftalmología", emitidas: 1, diseno: null },
];
const OPC_WEBINARS: OpcionConstancia[] = [
  { ref: "anestesia", titulo: "Anestesia felina", emitidas: 2, diseno: "webinar_7" },
  { ref: "dermatitis-atopica", titulo: "Dermatitis atópica", emitidas: 1, diseno: null },
  { ref: "gabapentina", titulo: "Gabapentina", emitidas: 0, diseno: "webinar_9" },
];
const DISENO: DisenoConstancia = {
  clave: "webinar_9",
  nombre: "Webinar de gabapentina",
  tipo: "webinar",
  imagen: "https://almacen.ficticio.test/constancias/kiron/webinar_9.jpg",
  aspecto: 1.2941,
  caja: { x: 50, y: 40, w: 60, tam: 30, peso: 700, color: "#1d1d1b" },
  usos: [{ ref: "gabapentina", titulo: "Gabapentina", emitidas: 0, diseno: "webinar_9" }],
  emitidas: 0,
};

const API = {
  ...BASE,
  "/api/admin/constancias/cursos": EMITIDAS_CURSOS,
  "/api/admin/constancias/webinars": EMITIDAS_WEBINARS,
  "/api/admin/constancias/cursos/opciones": OPC_CURSOS,
  "/api/admin/constancias/webinars/opciones": OPC_WEBINARS,
  "/api/admin/constancias/cursos/disenos": [],
  "/api/admin/constancias/webinars/disenos": [DISENO],
};

describe("Constancias en el administrador", () => {
  it("emitidas de cursos: titular, correo, búsqueda y filtro; sin nombre no se descarga", async () => {
    const calls = mockAdmin(API);
    act(() => session.login("admin"));
    renderApp("/admin/constancias");
    expect(await screen.findByRole("heading", { level: 1, name: "Constancias" })).toBeInTheDocument();
    expect(await screen.findByText("Ana Ficticia López")).toBeInTheDocument();
    expect(screen.getByText("ana@ficticio.test")).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Tipo de constancia" })).getByRole("link", { name: "Cursos y diplomados" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByText("Origen")).toBeNull();
    expect(screen.getByRole("button", { name: "Descargar · KI-2026-000010" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Descargar · ab12cd34ef56ab78" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Verificar · ab12cd34ef56ab78" })).toHaveAttribute("href", "/verificar/ab12cd34ef56ab78");

    fireEvent.change(screen.getByRole("textbox", { name: "Nombre, correo o folio" }), { target: { value: "ana@" } });
    fireEvent.submit(screen.getByRole("search"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/admin/constancias/cursos?buscar=ana%40")).toBe(true));
    fireEvent.change(screen.getByLabelText("Curso o diplomado"), { target: { value: "oftalmologia" } });
    await waitFor(() => expect(calls.some((c) => c.url === "/api/admin/constancias/cursos?buscar=ana%40&ref=oftalmologia")).toBe(true));
  });

  it("webinars por separado: sus emitidas y sus diseños; edita el nombre y lo guarda", async () => {
    const calls = mockAdmin({
      ...API,
      "/api/admin/constancias/disenos/webinar_9": (_m: string, b: { caja: DisenoConstancia["caja"] }) => ({ ...DISENO, caja: b.caja }),
      "/api/admin/constancias/disenos/webinar_9/usos": () => ({ diseno: DISENO, actualizadas: 1 }),
    });
    act(() => session.login("admin"));
    renderApp("/admin/constancias/webinars");
    expect(await screen.findByText("Dermatitis atópica")).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Tipo de constancia" })).getByRole("link", { name: "Webinars" })).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("button", { name: "Diseños" }));
    expect(await screen.findByText("1 webinars usan el diseño por defecto. Asígnales uno desde el diseño.")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Editar · Webinar de gabapentina" }));

    const nombre = await screen.findByRole("button", { name: /^Mover el nombre/ });
    const guardar = screen.getByRole("button", { name: "Guardar cambios" });
    expect(guardar).toBeDisabled();
    fireEvent.keyDown(nombre, { key: "ArrowRight" });
    fireEvent.change(screen.getByLabelText(/Tamaño de letra/), { target: { value: "36" } });
    expect(guardar).toBeEnabled();
    fireEvent.click(guardar);
    await waitFor(() =>
      expect(sent(calls, "PATCH", "/api/admin/constancias/disenos/webinar_9")).toEqual([{ caja: { x: 50.5, y: 40, w: 60, tam: 36, peso: 700, color: "#1d1d1b" } }]),
    );

    /* Asignación: agrega el webinar que usaba el diseño por defecto. */
    const asignar = screen.getByRole("group", { name: "Webinars que usan este diseño" });
    /* El que ya tiene otro diseño va al final y no se puede elegir. */
    const casillas = within(asignar).getAllByRole("checkbox");
    expect(casillas.map((c) => c.closest("label")?.textContent?.split(/\d/)[0])).toEqual(["Gabapentina", "Dermatitis atópica", "Anestesia felina"]);
    expect(casillas[2]).toBeDisabled();
    expect(casillas[2]!.closest("label")!.querySelector("s")).toHaveTextContent("Anestesia felina");
    expect(casillas[0]!.closest("label")!.querySelector("s")).toBeNull();
    fireEvent.click(within(asignar).getByRole("checkbox", { name: /Dermatitis atópica/ }));
    fireEvent.click(within(asignar).getByRole("button", { name: "Guardar asignación" }));
    await waitFor(() => expect(sent(calls, "PUT", "/api/admin/constancias/disenos/webinar_9/usos")).toEqual([{ refs: ["gabapentina", "dermatitis-atopica"] }]));
  });

  it("elimina un diseño sin constancias emitidas; uno con emitidas no tiene el botón", async () => {
    const usado: DisenoConstancia = { ...DISENO, clave: "webinar_10", nombre: "Webinar con emitidas", emitidas: 4 };
    const calls = mockAdmin({ ...API, "/api/admin/constancias/webinars/disenos": [DISENO, usado], "/api/admin/constancias/disenos/webinar_9": () => null });
    act(() => session.login("admin"));
    renderApp("/admin/constancias/webinars/disenos");
    const borrar = await screen.findByRole("button", { name: "Eliminar diseño · Webinar de gabapentina" });
    expect(screen.queryByRole("button", { name: "Eliminar diseño · Webinar con emitidas" })).not.toBeInTheDocument();
    fireEvent.click(borrar);
    expect(await screen.findByText(/se quita de 1 cursos o webinars/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === "DELETE" && c.url === "/api/admin/constancias/disenos/webinar_9")).toBe(true));
  });

  it("la pestaña anterior de Academia lleva a los diseños de cursos", async () => {
    mockAdmin(API);
    act(() => session.login("admin"));
    renderApp("/admin/academia/constancias");
    expect(await screen.findByText("Todavía no hay diseños de cursos")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/admin/constancias/cursos/disenos");
  });

  it.each(["/admin/constancias", "/admin/constancias/webinars/disenos"])("%s no deja textos sin traducir", async (path) => {
    mockAdmin(API);
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp(path);
    await screen.findByRole("heading", { level: 1 });
    await settle();
    await settle();
    expect(getMissing()).toEqual([]);
    session.setLang("es");
  });
});

describe("certificados del médico", () => {
  it("tres píldoras, Webinars, Cursos y Diplomados, sin columna de origen ni aviso (K-32)", async () => {
    act(() => session.login("mvz"));
    mockApi({
      "/api/me/constancias": [
        { folio: "KI-2026-001234", tipo: "diplomado", ref: "inmunologia", titulo: "Módulo 1", fecha: "12/09/2026", origen: "migrada" },
        { folio: "KI-2026-001388", tipo: "webinar", ref: "gabapentina", titulo: "Gabapentina en neurología canina", fecha: "15/10/2026", origen: "webinar" },
      ],
    });
    renderApp("/panel/constancias");
    const webinars = await screen.findByRole("tab", { name: /Webinars/ });
    expect(webinars).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Gabapentina en neurología canina")).toBeInTheDocument();
    expect(screen.queryByText("Módulo 1")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /Diplomados/ }));
    expect(await screen.findByText("Módulo 1")).toBeInTheDocument();
    expect(screen.queryByText("Gabapentina en neurología canina")).toBeNull();
    expect(screen.getByTestId("location")).toHaveTextContent("/panel/constancias?tipo=diplomados");
    fireEvent.click(screen.getByRole("tab", { name: /Cursos/ }));
    expect(await screen.findByText("Todavía no tienes certificados de cursos.")).toBeInTheDocument();
    expect(screen.queryByText("Origen")).toBeNull();
    expect(screen.queryByText(/Un certificado emitido se queda en tu cuenta/)).toBeNull();
  });

  it("mis cursos: Mis certificados arriba a la izquierda", async () => {
    act(() => session.login("mvz"));
    mockApi({ "/api/me/constancias": [] });
    renderApp("/panel/cursos");
    const boton = await screen.findByRole("link", { name: /Mis certificados/ });
    expect(boton.closest(".pn-barra")).not.toBeNull();
  });

  it("mis cursos en carrusel: una fila; sin desbordar no hay flechas", async () => {
    act(() => session.login("mvz"));
    const curso = (slug: string, title: string): MyCourse => ({
      course: { slug, title, tone: "a", cat: "Odontología", img: "" } as unknown as Course,
      hechas: 1,
      total: 4,
      pct: 25,
      intentosUsados: 0,
      intentosMax: null,
      notaFinal: null,
      examen: "bloqueado",
      constancia: null,
    });
    mockApi({
      "/api/me/constancias": [],
      "/api/me/cursos": { cursos: [curso("odontologia", "Temas selectos"), curso("oftalmologia", "Oftalmología")], solicitudes: [] },
    });
    renderApp("/panel/cursos");
    await screen.findAllByRole("progressbar", { name: "Avance" });
    const carrusel = document.querySelector<HTMLElement>("section.ccar");
    expect(carrusel).not.toBeNull();
    expect(carrusel!.getAttribute("aria-roledescription")).toBe("carrusel");
    expect(within(carrusel!).getAllByRole("link")).toHaveLength(2);
    expect(document.querySelector(".grid-p.three .ccard")).toBeNull();
    expect(screen.queryByRole("button", { name: "Ver más cursos" })).toBeNull();
  });
});
