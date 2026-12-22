/* Constancia de cada webinar o curso (decisión del 10/12/2026): plantilla horizontal (por defecto) y vertical opcional,
   con el editor del nombre. El médico descarga la vertical si existe. */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CertificateSummary, ConstanciaDeRef, DisenoConstancia } from "@kiron/shared";
import { session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { mockApi } from "../academia/testing";
import { mockAdmin, sent } from "./testing";

/* jsdom no carga imágenes: la plantilla elegida llega ya leída (1650 × 1275, horizontal). */
vi.mock("./constancias/Disenos", async (orig) => ({
  ...(await orig<typeof import("./constancias/Disenos")>()),
  prepararImagen: async () => ({ imagen: "data:image/png;base64,AAAA", ancho: 1650, alto: 1275 }),
}));

const diseno = (clave: string, aspecto: number, extra: Partial<DisenoConstancia> = {}): DisenoConstancia => ({
  clave,
  nombre: `Dermatitis atópica · ${aspecto >= 1 ? "Horizontal" : "Vertical"}`,
  tipo: "webinar",
  imagen: `https://almacen.ficticio.test/constancias/kiron/${clave}.png`,
  aspecto,
  caja: { x: 50, y: 45, w: 70, tam: 40, peso: 700, color: "#181818" },
  usos: [{ ref: "dermatitis-atopica", titulo: "Dermatitis atópica", emitidas: 3, diseno: clave }],
  emitidas: 3,
  ...extra,
});
const REF = (o: Partial<ConstanciaDeRef> = {}): ConstanciaDeRef => ({
  grupo: "webinars",
  ref: "dermatitis-atopica",
  titulo: "Dermatitis atópica",
  emitidas: 3,
  horizontal: diseno("webinar_h", 1.2941),
  vertical: null,
  porDefecto: "horizontal",
  ...o,
});
const RUTA = "/api/admin/constancias/webinars/de/dermatitis-atopica";

describe("constancia de un webinar en el administrador", () => {
  it("sin ninguna plantilla abre en Vertical, marcada por defecto, y avisa que el médico la ve como no disponible", async () => {
    mockAdmin({ [RUTA]: REF({ horizontal: null, vertical: null, porDefecto: "vertical" }) });
    act(() => session.login("admin"));
    renderApp("/admin/constancias/webinars/de/dermatitis-atopica");
    const vertical = await screen.findByRole("tab", { name: /Vertical/ });
    expect(vertical).toHaveAttribute("aria-selected", "true");
    expect(vertical).toHaveTextContent(/por defecto/);
    expect(screen.getByRole("tab", { name: /Horizontal/ })).toHaveTextContent(/sin plantilla/);
    expect(screen.queryByText(/diseño de Kirón/)).not.toBeInTheDocument();
    expect(screen.getByText(/Sin plantilla, el médico ve «Constancia aún no disponible»/)).toBeInTheDocument();
    expect(screen.getByText("Sube la plantilla vertical")).toBeInTheDocument();
  });

  it("horizontal por defecto con su editor; vertical sin plantilla pide subirla", async () => {
    const calls = mockAdmin({
      [RUTA]: REF(),
      "/api/admin/constancias/disenos/webinar_h": (_m: string, b: { caja: DisenoConstancia["caja"] }) => diseno("webinar_h", 1.2941, { caja: b.caja }),
    });
    act(() => session.login("admin"));
    renderApp("/admin/constancias/webinars/de/dermatitis-atopica");
    const titulo = await screen.findByRole("heading", { name: "Constancia" });
    await waitFor(() => expect(titulo.nextElementSibling).toHaveTextContent("Dermatitis atópica · 3 emitidas"));
    expect(screen.getByRole("tab", { name: /Horizontal/ })).toHaveAttribute("aria-selected", "true");

    /* Mover el nombre, cambiar tamaño y color, y guardar. */
    const nombre = await screen.findByRole("button", { name: /^Mover el nombre/ });
    fireEvent.keyDown(nombre, { key: "ArrowDown" });
    fireEvent.change(screen.getByLabelText(/Tamaño de letra/), { target: { value: "32" } });
    fireEvent.change(screen.getByLabelText("Color"), { target: { value: "#577F00" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(sent(calls, "PATCH", "/api/admin/constancias/disenos/webinar_h")).toEqual([{ caja: { x: 50, y: 45.5, w: 70, tam: 32, peso: 700, color: "#577f00" } }]),
    );
    /* En la constancia de un webinar no se pide nombre del diseño. */
    expect(screen.queryByLabelText("Nombre del diseño")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Vertical/ }));
    expect(await screen.findByText("Sube la plantilla vertical")).toBeInTheDocument();
    expect(screen.getByLabelText("Elegir la plantilla vertical")).toHaveAttribute("type", "file");
  }, 20_000);

  it("con vertical: se edita aparte y se puede quitar", async () => {
    const calls = mockAdmin({
      [RUTA]: REF({ vertical: diseno("webinar_v", 0.7727) }),
      [`${RUTA}/vertical`]: () => REF(),
    });
    act(() => session.login("admin"));
    renderApp("/admin/constancias/webinars/de/dermatitis-atopica");
    fireEvent.click(await screen.findByRole("tab", { name: /Vertical/ }));
    expect(await screen.findByRole("button", { name: "Quitar versión vertical" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar versión vertical" }));
    fireEvent.click(await screen.findByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === "DELETE" && c.url === `${RUTA}/vertical`)).toBe(true));
  }, 20_000);

  it("cambiar la plantilla horizontal pide confirmar: las emitidas también la toman", async () => {
    const calls = mockAdmin({
      [RUTA]: REF(),
      [`${RUTA}/horizontal`]: () => ({ ...REF({ horizontal: diseno("webinar_h2", 1.2941) }), actualizadas: 3 }),
    });
    act(() => session.login("admin"));
    renderApp("/admin/constancias/webinars/de/dermatitis-atopica");
    const archivo = await screen.findByLabelText("Elegir la plantilla horizontal");
    fireEvent.change(archivo, { target: { files: [new File(["x"], "nueva.png", { type: "image/png" })] } });
    expect(await screen.findByText("Las 3 constancias ya emitidas también cambiarán a la nueva plantilla. Folio, nombre y fecha no cambian.")).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === "POST")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Cambiar plantilla" }));
    await waitFor(() => expect(sent(calls, "POST", `${RUTA}/horizontal`)).toEqual([{ imagen: "data:image/png;base64,AAAA", ancho: 1650, alto: 1275 }]));
    expect(await screen.findByText("Plantilla cambiada · 3 constancias emitidas ya usan la nueva")).toBeInTheDocument();
  }, 20_000);

  it("una plantilla compartida avisa que los cambios se ven en los demás", async () => {
    const compartido = diseno("webinar_h", 1.2941, {
      usos: [
        { ref: "dermatitis-atopica", titulo: "Dermatitis atópica", emitidas: 3, diseno: "webinar_h" },
        { ref: "otitis", titulo: "Otitis", emitidas: 1, diseno: "webinar_h" },
      ],
    });
    mockAdmin({ [RUTA]: REF({ horizontal: compartido }) });
    act(() => session.login("admin"));
    renderApp("/admin/constancias/webinars/de/dermatitis-atopica");
    expect(await screen.findByText("Esta plantilla también la usan 1 webinars más: los cambios se ven en todos.")).toBeInTheDocument();
  }, 20_000);

  it("un webinar con plantilla vertical abre en Vertical, marcada por defecto, y Horizontal queda opcional", async () => {
    mockAdmin({ [RUTA]: REF({ horizontal: null, vertical: diseno("webinar_v", 0.7729), porDefecto: "vertical" }) });
    act(() => session.login("admin"));
    renderApp("/admin/constancias/webinars/de/dermatitis-atopica");
    const vertical = await screen.findByRole("tab", { name: /Vertical/ });
    expect(vertical).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tab")[0]).toBe(vertical);
    expect(vertical).toHaveTextContent(/por defecto/);
    expect(screen.queryByRole("button", { name: /Quitar versión vertical/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Horizontal/ }));
    expect(await screen.findByText("Opcional. Si la subes, las constancias se emiten en horizontal y la vertical queda como opción al descargar.")).toBeInTheDocument();
  }, 20_000);
});

describe("certificados del médico con versión vertical", () => {
  afterEach(() => vi.restoreAllMocks());

  /* El botón "Vertical" salió del panel (PR #114, 17/12/2026): solo queda "Ver constancia", que abre la horizontal. */
  it("el panel ya no muestra el botón vertical; Ver constancia abre la horizontal", async () => {
    const certs: CertificateSummary[] = [
      { folio: "KI-2026-000020", tipo: "webinar", ref: "dermatitis-atopica", titulo: "Dermatitis atópica", fecha: "10/12/2026", origen: "webinar", vertical: true },
      { folio: "KI-2026-000021", tipo: "webinar", ref: "otitis", titulo: "Otitis", fecha: "11/12/2026", origen: "webinar" },
    ];
    vi.spyOn(window, "open").mockReturnValue({ close: () => undefined } as unknown as Window);
    act(() => session.login("mvz"));
    const calls = mockApi({ "/api/me/constancias": certs, "/api/me/constancias/KI-2026-000020": {} });
    renderApp("/panel/constancias?tipo=webinars");
    const ver = await screen.findByRole("button", { name: "Ver constancia KI-2026-000020" });
    expect(screen.queryByRole("button", { name: /vertical/i })).not.toBeInTheDocument();
    fireEvent.click(ver);
    await waitFor(() => expect(calls.some((c) => c.url === "/api/me/constancias/KI-2026-000020")).toBe(true));
  }, 20_000);
});
