/* Banners del inicio: el inicio los muestra a todo lo ancho (o el carrusel si no hay) y el administrador los publica,
   ordena y borra. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Banner } from "@kiron/shared";
import { clearMissing, getMissing } from "../../i18n";
import { session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { DASHBOARD, mockAdmin, sent } from "./testing";

const banner = (id: string, extra: Partial<Banner> = {}): Banner => ({
  id,
  titulo: `Banner ${id}`,
  enlace: "/productos",
  imagen: `/img/${id}.webp`,
  imagenMovil: null,
  ancho: 1920,
  alto: 640,
  orden: 0,
  publicado: true,
  ...extra,
});

describe("inicio con banners", () => {
  it("muestra los banners publicados a todo lo ancho, con enlace y versión para celular", async () => {
    mockAdmin({ "/api/banners": [banner("a", { imagenMovil: "/img/am.webp" }), banner("b", { enlace: "https://kironmexico.com/promo" })] });
    session.logout();
    renderApp("/");
    const img = await screen.findByRole("img", { name: "Banner a" });
    expect(img.closest("a")).toHaveAttribute("href", "/productos");
    expect(img.closest("picture")?.querySelector("source")).toHaveAttribute("srcset", "/img/am.webp");
    const externo = screen.getByRole("img", { name: "Banner b", hidden: true }).closest("a");
    expect(externo).toHaveAttribute("target", "_blank");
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

  it("lista los banners y publica, ordena y borra", async () => {
    const calls = mockAdmin({ "/api/admin/tablero": DASHBOARD, "/api/admin/banners": lista(), "/api/admin/banners/b": banner("b"), "/api/admin/banners/orden": lista() });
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

  it("sin banners, invita a subir el primero", async () => {
    mockAdmin({ "/api/admin/tablero": DASHBOARD, "/api/admin/banners": [] });
    session.login("admin");
    renderApp("/admin/banners");
    expect(await screen.findByText("Todavía no hay banners. Sube el primero para que abra la página de inicio.")).toBeInTheDocument();
    expect(screen.getByText("No hay banners publicados: el inicio muestra el carrusel de destacados.")).toBeInTheDocument();
  });

  it("el formulario está traducido al inglés", async () => {
    mockAdmin({ "/api/admin/tablero": DASHBOARD, "/api/admin/banners": [banner("a", { imagenMovil: "/img/am.webp" })] });
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp("/admin/banners");
    fireEvent.click(await screen.findByRole("button", { name: "Edit · Banner a" }));
    expect(await screen.findByLabelText("Alt text")).toHaveValue("Banner a");
    fireEvent.click(screen.getAllByRole("button", { name: "New banner" })[0]!);
    expect(await screen.findByText("Desktop image", { selector: "span" })).toBeInTheDocument();
    expect(getMissing()).toEqual([]);
    session.setLang("es");
  });
});
