/* Banners del inicio: abren el inicio (con el buscador debajo), a todo lo ancho y con su encuadre y el administrador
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
  encuadreMovil: ENCUADRE_INICIAL,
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
const VERTICAL: BannerImagen = { ref: "subida:33333333-3333-3333-3333-333333333333", origen: "subida", id: "33333333-3333-3333-3333-333333333333", nombre: "Vibix vertical", url: "/img/vibix-m.webp", ancho: 1080, alto: 1350, enUso: 0 };
BIBLIOTECA.push(VERTICAL);

describe("inicio con banners", () => {
  it("muestra los banners publicados a todo lo ancho, con el encuadre de cada versión, enlace y versión móvil", async () => {
    mockAdmin({
      "/api/banners": [
        banner("a", {
          imagenMovil: "/img/am.webp",
          imagenMovilRef: "curso:x",
          encuadre: { ajuste: "completa", x: 20, y: 80, zoom: 150, fondo: "#f4f8ec" },
          encuadreMovil: { ajuste: "rellenar", x: 60, y: 40, zoom: 120, fondo: "#000000" },
        }),
        banner("b", { enlace: "https://kironmexico.com/promo" }),
      ],
    });
    session.logout();
    renderApp("/");
    const img = await screen.findByRole("img", { name: "Banner a" });
    const slide = img.closest(".bnr-slide") as HTMLElement;
    expect(slide.style.getPropertyValue("--bnr-fit-d")).toBe("contain");
    expect(slide.style.getPropertyValue("--bnr-pos-d")).toBe("20% 80%");
    expect(slide.style.getPropertyValue("--bnr-tr-d")).toBe("scale(1.5)");
    expect(slide.style.getPropertyValue("--bnr-bg-d")).toBe("#f4f8ec");
    expect(slide.style.getPropertyValue("--bnr-fit-m")).toBe("cover");
    expect(slide.style.getPropertyValue("--bnr-pos-m")).toBe("60% 40%");
    expect(slide).toHaveClass("has-m");
    expect(img.closest("a")).toHaveAttribute("href", "/productos");
    expect(img.closest("picture")?.querySelector("source")).toHaveAttribute("srcset", "/img/am.webp");
    expect(screen.getByRole("img", { name: "Banner b", hidden: true }).closest("a")).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("button", { name: "Ir al destacado 2" })).toBeInTheDocument();
    /* Opción D: tarjeta contenida y barra de controles debajo (contador, barras, texto con enlace y flechas). */
    expect(img.closest(".wrap .bnr-card")).not.toBeNull();
    const ctrl = document.querySelector(".bnr-ctrl") as HTMLElement;
    expect(ctrl.querySelector(".bnr-count")).toHaveTextContent("01 / 02");
    expect(ctrl.querySelector(".bnr-cap")).toHaveTextContent("Banner a");
    expect(ctrl.querySelector(".bnr-cap a")).toHaveAttribute("href", "/productos");
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(ctrl.querySelector(".bnr-count")).toHaveTextContent("02 / 02");
    expect(ctrl.querySelector(".bnr-bars button.done")).not.toBeNull();
    expect(ctrl.querySelector(".bnr-cap a")).toHaveAttribute("target", "_blank");
    /* El carrusel de banners y, debajo, el buscador con sus píldoras; sin el carrusel de destacados ni las estadísticas. */
    expect(document.querySelector("#hcar")).toBeNull();
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(document.querySelector(".hf-inicio .hero-chips a")).toHaveAttribute("href", "/productos?q=Oft%C3%A1lmicos");
    expect(document.querySelector(".hero-stats")).toBeNull();
  });

  it("sin banners publicados, el inicio abre con el buscador", async () => {
    mockAdmin({ "/api/banners": [] });
    session.logout();
    renderApp("/");
    await waitFor(() => expect(document.querySelector(".bnr-hold")).toBeNull());
    expect(document.querySelector(".hero-banners")).toBeNull();
    expect(document.querySelector("#hcar")).toBeNull();
    expect(screen.getByRole("search")).toBeInTheDocument();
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

  it("arma un banner con versión web y móvil, cada una con su encuadre", async () => {
    const calls = mockAdmin({ ...base(), "/api/admin/banners": (m: string) => (m === "POST" ? banner("n") : []) });
    session.login("admin");
    renderApp("/admin/banners");
    fireEvent.click((await screen.findAllByRole("button", { name: "Nuevo banner" }))[0]!);
    fireEvent.click(await screen.findByRole("button", { name: "Webinars" }));
    expect(screen.queryByRole("button", { name: "Elegir · Vibix" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Todas" }));
    fireEvent.click(screen.getByRole("button", { name: "Elegir · Vibix" }));
    expect(await screen.findByLabelText("Texto alternativo")).toHaveValue("Vibix");
    /* Editor a pantalla completa: lienzo con la proporción real y ajustes a la derecha. */
    expect(screen.getByRole("dialog", { name: "Nuevo banner" })).toBeInTheDocument();
    expect(screen.getByText("Versión web · 1920 × 800 px (12:5)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /^Completa/ }));
    fireEvent.change(screen.getByRole("slider", { name: /Zoom/ }), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("tab", { name: /Versión móvil/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "Elegir versión móvil" })[0]!);
    const opciones = await screen.findAllByRole("button", { name: /^Elegir · / });
    expect(opciones[0]).toHaveAccessibleName("Elegir · Vibix vertical");
    fireEvent.click(opciones[0]!);
    expect(await screen.findByText("Versión móvil · 1080 × 1350 px (4:5)")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("slider", { name: /Horizontal/ }), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar banner" }));
    await waitFor(() =>
      expect(sent(calls, "POST", "/api/admin/banners")).toEqual([
        {
          titulo: "Vibix",
          enlace: null,
          publicado: true,
          imagen: BIBLIOTECA[0]!.ref,
          imagenMovil: VERTICAL.ref,
          encuadre: { ...ENCUADRE_INICIAL, ajuste: "completa", zoom: 150 },
          encuadreMovil: { ...ENCUADRE_INICIAL, x: 30 },
        },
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

  it("el editor muestra la vista previa en escritorio y celular y avisa antes de salir con cambios sin guardar", async () => {
    mockAdmin({ ...base(), "/api/admin/banners": lista() });
    session.login("admin");
    renderApp("/admin/banners");
    fireEvent.click(await screen.findByRole("button", { name: "Editar · Banner a" }));
    expect(await screen.findByRole("dialog", { name: "Editar banner" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Vista previa" }));
    expect(screen.getByText("Así se verá en el inicio, en escritorio.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Versión móvil/ }));
    expect(screen.getByText("Sin versión móvil: en celular se ve la versión web.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("tab", { name: /Versión web/ }));
    fireEvent.click(screen.getByRole("button", { name: "Arriba a la izquierda" }));
    expect(screen.getByText("Cambios sin guardar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /Banner b/ }));
    expect(await screen.findByText("Tienes cambios sin guardar en este banner. Si sales, se pierden.")).toBeInTheDocument();
  });

  it("la página, la biblioteca y el formulario están traducidos al inglés", async () => {
    mockAdmin({ ...base(), "/api/admin/banners": [banner("a", { imagenMovil: "/img/am.webp", imagenMovilRef: "curso:oftalmologia" })] });
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp("/admin/banners");
    fireEvent.click(await screen.findByRole("button", { name: "Edit · Banner a" }));
    expect(await screen.findByLabelText("Alt text")).toHaveValue("Banner a");
    fireEvent.click(screen.getByRole("tab", { name: /Mobile version/ }));
    expect(await screen.findByText("Mobile version · 1080 × 1350 px (4:5)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change image" }));
    expect(await screen.findByText("Vibix")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByText("This is how it will look on phones.")).toBeInTheDocument();
    expect(getMissing()).toEqual([]);
    session.setLang("es");
  });
});
