/* Banners del inicio: el inicio los muestra a todo lo ancho con su encuadre (o el carrusel si no hay) y el administrador
   los arma con imágenes de la biblioteca, los publica, ordena y borra. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ENCUADRE_INICIAL, type Banner, type BannerImagen } from "@kiron/shared";
import { clearMissing, getMissing } from "../../i18n";
import { session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { DASHBOARD, mockAdmin, sent } from "./testing";

const banner = (id: string, extra: Partial<Banner> = {}): Banner => ({
  id,
  titulo: `Banner ${id}`,
  enlace: "/productos",
  imagenRef: `subida:${id}`,
  imagen: `/img/${id}.webp`,
  imagenMovilRef: null,
  imagenMovil: null,
  encuadre: ENCUADRE_INICIAL,
  orden: 0,
  publicado: true,
  ...extra,
});
const BIBLIOTECA: BannerImagen[] = [
  { ref: "subida:11111111-1111-1111-1111-111111111111", origen: "subida", id: "11111111-1111-1111-1111-111111111111", nombre: "Vibix", url: "/img/vibix.webp", ancho: 2400, alto: 900, enUso: 0 },
  { ref: "subida:22222222-2222-2222-2222-222222222222", origen: "subida", id: "22222222-2222-2222-2222-222222222222", nombre: "Usada", url: "/img/usada.webp", ancho: 1920, alto: 640, enUso: 1 },
  { ref: "webinar:dermatitis", origen: "webinar", id: null, nombre: "Dermatitis atópica", url: "/img/flyer.webp", ancho: null, alto: null, enUso: 0 },
  { ref: "curso:oftalmologia", origen: "curso", id: null, nombre: "Oftalmología", url: "/img/curso.webp", ancho: null, alto: null, enUso: 0 },
];

describe("inicio con banners", () => {
  it("muestra los banners publicados a todo lo ancho, con su encuadre, enlace y versión para celular", async () => {
    mockAdmin({
      "/api/banners": [
        banner("a", { imagenMovil: "/img/am.webp", encuadre: { ajuste: "completa", x: 20, y: 80, zoom: 150, fondo: "#f4f8ec" } }),
        banner("b", { enlace: "https://kironmexico.com/promo" }),
      ],
    });
    session.logout();
    renderApp("/");
    const img = await screen.findByRole("img", { name: "Banner a" });
    expect(img.style.objectFit).toBe("contain");
    expect(img.style.objectPosition).toBe("20% 80%");
    expect(img.style.transform).toBe("scale(1.5)");
    expect(img.closest("a")).toHaveAttribute("href", "/productos");
    expect(img.closest("picture")?.querySelector("source")).toHaveAttribute("srcset", "/img/am.webp");
    expect(screen.getByRole("img", { name: "Banner b", hidden: true }).closest("a")).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("button", { name: "Ir al destacado 2" })).toBeInTheDocument();
    expect(document.querySelector("#hcar")).toBeNull();
    expect(screen.getByRole("search")).toBeInTheDocument();
  });

  it("sin banners publicados, abre con el carrusel de destacados", async () => {
    mockAdmin({ "/api/banners": [] });
    session.logout();
    renderApp("/");
    await waitFor(() => expect(document.querySelector("#hcar")).not.toBeNull());
  });
});

describe("administrador de banners", () => {
  const lista = () => [banner("a"), banner("b", { orden: 1, publicado: false })];
  const base = () => ({ "/api/admin/tablero": DASHBOARD, "/api/admin/banners/biblioteca": BIBLIOTECA });

  it("lista los banners y publica, ordena y borra", async () => {
    const calls = mockAdmin({ ...base(), "/api/admin/banners": lista(), "/api/admin/banners/b": banner("b"), "/api/admin/banners/orden": lista() });
    session.login("admin");
    renderApp("/admin/banners");
    expect(await screen.findByRole("heading", { level: 1, name: "Banners" })).toBeInTheDocument();
    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[1]!).getByText("Oculto")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: "Publicado · Banner b" }));
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/banners/b")).toEqual([{ publicado: true }]));
    fireEvent.click(screen.getByRole("button", { name: "Subir · Banner b" }));
    await waitFor(() => expect(sent(calls, "PUT", "/api/admin/banners/orden")).toEqual([{ ids: ["b", "a"] }]));
    fireEvent.click(screen.getByRole("button", { name: "Borrar · Banner b" }));
    fireEvent.click(await screen.findByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === "DELETE" && c.url === "/api/admin/banners/b")).toBe(true));
  });

  it("arma un banner con una imagen de la biblioteca y su encuadre", async () => {
    const calls = mockAdmin({ ...base(), "/api/admin/banners": (m: string) => (m === "POST" ? banner("n") : []) });
    session.login("admin");
    renderApp("/admin/banners");
    fireEvent.click((await screen.findAllByRole("button", { name: "Nuevo banner" }))[0]!);
    fireEvent.click(await screen.findByRole("button", { name: "Webinars" }));
    expect(screen.queryByRole("button", { name: "Elegir · Vibix" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Todas" }));
    fireEvent.click(screen.getByRole("button", { name: "Elegir · Vibix" }));
    expect(await screen.findByLabelText("Texto alternativo")).toHaveValue("Vibix");
    fireEvent.click(screen.getByRole("radio", { name: "Completa" }));
    fireEvent.change(screen.getByRole("slider", { name: /Zoom/ }), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar banner" }));
    await waitFor(() =>
      expect(sent(calls, "POST", "/api/admin/banners")).toEqual([
        { titulo: "Vibix", enlace: null, publicado: true, imagen: BIBLIOTECA[0]!.ref, imagenMovil: null, encuadre: { ...ENCUADRE_INICIAL, ajuste: "completa", zoom: 150 } },
      ]),
    );
  });

  it("en la biblioteca solo se quitan las subidas que ningún banner usa", async () => {
    const calls = mockAdmin({ ...base(), "/api/admin/banners": [], [`/api/admin/banners/biblioteca/${BIBLIOTECA[0]!.id}`]: null });
    session.login("admin");
    renderApp("/admin/banners");
    fireEvent.click(await screen.findByRole("tab", { name: "Biblioteca" }));
    expect(await screen.findByText("Dermatitis atópica")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar · Usada" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Quitar · Dermatitis atópica" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Quitar · Vibix" }));
    fireEvent.click(await screen.findByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === "DELETE" && c.url === `/api/admin/banners/biblioteca/${BIBLIOTECA[0]!.id}`)).toBe(true));
  });

  it("la página, la biblioteca y el formulario están traducidos al inglés", async () => {
    mockAdmin({ ...base(), "/api/admin/banners": [banner("a", { imagenMovil: "/img/am.webp", imagenMovilRef: "curso:oftalmologia" })] });
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp("/admin/banners");
    fireEvent.click(await screen.findByRole("button", { name: "Edit · Banner a" }));
    expect(await screen.findByLabelText("Alt text")).toHaveValue("Banner a");
    fireEvent.click(screen.getAllByRole("button", { name: "Change image" })[0]!);
    expect(await screen.findByText("Vibix")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Library" }));
    expect(getMissing()).toEqual([]);
    session.setLang("es");
  });
});
