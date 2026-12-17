/* Administración de productos (ADR-009): barra lateral, listado con filtros, editor con slug y fotos, y borrado con confirmación. */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expandProduct, type AdminProduct, type AdminProductList } from "@kiron/shared";
import { clearMissing, getMissing } from "../../../i18n";
import { session } from "../../../state/session";
import { PRODUCTS } from "../../../test/fixtures";
import { renderApp } from "../../../test/utils";
import { DASHBOARD, mockAdmin, sent } from "../testing";

const where = () => screen.getByTestId("location").textContent;
const toastText = () => document.querySelector(".toast .msg")?.textContent ?? "";

const ITEMS: AdminProduct[] = [
  expandProduct({ ...PRODUCTS[0]!, sku: "KI-OF-01" }),
  expandProduct({ ...PRODUCTS[3]!, status: "draft", inventoryStatus: "out_of_stock" }),
];
const list = (items = ITEMS): AdminProductList => ({ items, total: items.length, counts: { all: 2, published: 1, draft: 1 } });

describe("productos en el administrador", () => {
  it("la barra lateral tiene Productos y el listado muestra SKU, inventario, categorías y estado", async () => {
    const calls = mockAdmin({ "/api/admin/tablero": DASHBOARD, "/api/admin/productos": list() });
    session.login("admin");
    renderApp("/admin");
    const nav = await screen.findByRole("navigation", { name: "Administrador" });
    fireEvent.click(within(nav).getByRole("link", { name: "Productos" }));
    await waitFor(() => expect(where()).toBe("/admin/productos"));
    expect(await screen.findByRole("heading", { level: 1, name: "Productos" })).toBeInTheDocument();
    const row = (await screen.findByRole("link", { name: "KirOftal Gotas" })).closest("tr")!;
    expect(within(row).getByText("KI-OF-01")).toBeInTheDocument();
    expect(within(row).getByText("En existencia")).toBeInTheDocument();
    expect(within(row).getByText("Publicado")).toBeInTheDocument();
    const draft = screen.getByRole("link", { name: "SpiroCard Duo 10" }).closest("tr")!;
    expect(within(draft).getByText("Agotado")).toBeInTheDocument();
    expect(within(draft).getByText("Borrador")).toBeInTheDocument();
    /* Un borrador no tiene "Ver" en el sitio. */
    expect(within(draft).queryByRole("link", { name: /Ver en el sitio/ })).toBeNull();
    expect(within(row).getByRole("link", { name: "Ver en el sitio · KirOftal Gotas" })).toHaveAttribute("href", "/producto/kiroftal");

    /* Filtros y búsqueda van a la API. */
    fireEvent.click(screen.getByRole("button", { name: /Borradores/ }));
    fireEvent.change(screen.getByLabelText("Inventario"), { target: { value: "out_of_stock" } });
    fireEvent.change(screen.getByLabelText("Buscar por nombre o SKU"), { target: { value: "KI-OF" } });
    fireEvent.submit(screen.getByLabelText("Buscar por nombre o SKU").closest("form")!);
    await waitFor(() => expect(calls.some((c) => c.url.includes("/api/admin/productos?") && c.url.includes("status=draft") && c.url.includes("inventory=out_of_stock") && c.url.includes("q=KI-OF"))).toBe(true));
  });

  it("borrar pide confirmación y llama DELETE", async () => {
    let items = ITEMS;
    const calls = mockAdmin({
      "/api/admin/tablero": DASHBOARD,
      "/api/admin/productos": () => list(items),
      "/api/admin/productos/kiroftal": (m: string) => {
        if (m === "DELETE") items = items.filter((p) => p.slug !== "kiroftal");
        return null;
      },
    });
    session.login("admin");
    renderApp("/admin/productos");
    fireEvent.click(await screen.findByRole("button", { name: "Borrar · KirOftal Gotas" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Se eliminará «KirOftal Gotas» del catálogo/)).toBeInTheDocument();
    expect(sent(calls, "DELETE", "/api/admin/productos/kiroftal")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(sent(calls, "DELETE", "/api/admin/productos/kiroftal")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("link", { name: "KirOftal Gotas" })).toBeNull());
    expect(toastText()).toContain("Producto eliminado");
  });

  it("Añadir nuevo producto: el slug sale del nombre, se cargan fotos y se publica", async () => {
    const calls = mockAdmin({
      "/api/admin/tablero": DASHBOARD,
      "/api/admin/productos": (m: string, b: unknown) => (m === "POST" ? expandProduct({ ...(b as AdminProduct), slug: "kirocardio-plus" }) : list()),
      "/api/admin/productos/kirocardio-plus": expandProduct({ name: "KiroCardio Plus", slug: "kirocardio-plus", cat: "Cardiológicos", img: "" }),
    });
    session.login("admin");
    renderApp("/admin/productos");
    fireEvent.click(await screen.findByRole("link", { name: "Añadir nuevo producto" }));
    await waitFor(() => expect(where()).toBe("/admin/productos/nuevo"));
    fireEvent.change(await screen.findByLabelText("Nombre del producto"), { target: { value: "KiroCardio Plus" } });
    expect(screen.getByLabelText("Enlace permanente (slug)")).toHaveValue("kirocardio-plus");

    /* Foto inválida: aviso y no se agrega. */
    const file = screen.getByTestId("prod-file");
    fireEvent.change(file, { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } });
    await waitFor(() => expect(toastText()).toContain("La foto debe ser JPG, PNG o WebP"));
    /* Foto por URL y otra por URL: la primera es la principal; la segunda se marca como principal. */
    fireEvent.change(screen.getByLabelText("Dirección de la foto"), { target: { value: "https://cdn.example.mx/a.webp" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar por URL" }));
    fireEvent.change(screen.getByLabelText("Dirección de la foto"), { target: { value: "https://cdn.example.mx/b.webp" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar por URL" }));
    fireEvent.click(screen.getByRole("button", { name: "Marcar como principal · foto 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Borrar · foto 2" }));

    fireEvent.change(screen.getByLabelText("Categoría principal"), { target: { value: "Cardiológicos" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Oftálmicos" }));
    fireEvent.change(screen.getByLabelText("Estado del inventario"), { target: { value: "on_backorder" } });
    fireEvent.change(screen.getByLabelText("SKU"), { target: { value: "KI-CA-01" } });
    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "published" } });
    fireEvent.click(screen.getByRole("switch", { name: "Destacado" }));
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));

    await waitFor(() => expect(sent(calls, "POST", "/api/admin/productos")).toHaveLength(1));
    expect(sent(calls, "POST", "/api/admin/productos")[0]).toMatchObject({
      name: "KiroCardio Plus",
      slug: "kirocardio-plus",
      cat: "Cardiológicos",
      categories: ["Oftálmicos"],
      img: "https://cdn.example.mx/b.webp",
      images: [],
      inventoryStatus: "on_backorder",
      stock: null,
      sku: "KI-CA-01",
      status: "published",
      featured: true,
    });
    await waitFor(() => expect(where()).toBe("/admin/productos/editar/kirocardio-plus"));
    expect(toastText()).toContain("Producto publicado");
  });

  it("editar un producto existente manda PATCH a su slug", async () => {
    const calls = mockAdmin({
      "/api/admin/tablero": DASHBOARD,
      "/api/admin/productos/kiroftal": (m: string, b: unknown) => (m === "PATCH" ? expandProduct({ ...ITEMS[0]!, ...(b as object) }) : ITEMS[0]),
    });
    session.login("admin");
    renderApp("/admin/productos/editar/kiroftal");
    expect(await screen.findByRole("heading", { level: 1, name: "Editar producto" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre del producto")).toHaveValue("KirOftal Gotas");
    /* Al editar, el slug ya no sigue al nombre. */
    fireEvent.change(screen.getByLabelText("Nombre del producto"), { target: { value: "KirOftal Gotas 10 ml" } });
    expect(screen.getByLabelText("Enlace permanente (slug)")).toHaveValue("kiroftal");
    fireEvent.change(screen.getByLabelText("Descripción corta"), { target: { value: "Gotas oftálmicas." } });
    fireEvent.click(screen.getByRole("button", { name: "Composición" }));
    expect(screen.getByLabelText<HTMLTextAreaElement>("Descripción completa").value).toContain("## Composición");
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/productos/kiroftal")).toHaveLength(1));
    expect(sent(calls, "PATCH", "/api/admin/productos/kiroftal")[0]).toMatchObject({ name: "KirOftal Gotas 10 ml", shortDesc: "Gotas oftálmicas.", sku: "KI-OF-01" });
    await waitFor(() => expect(toastText()).toContain("Producto actualizado"));
  });

  it("hacer click en la fila de un producto abre el editor y permite editar en Visual/Código y ver vista previa", async () => {
    mockAdmin({
      "/api/admin/tablero": DASHBOARD,
      "/api/admin/productos": list(),
      "/api/admin/productos/kiroftal": ITEMS[0],
    });
    session.login("admin");
    renderApp("/admin/productos");
    const skuCell = await screen.findByText("KI-OF-01");
    fireEvent.click(skuCell);
    await waitFor(() => expect(where()).toBe("/admin/productos/editar/kiroftal"));

    /* Inserta sección en modo Visual, edita su contenido y comprueba sincronización con Código. */
    fireEvent.click(await screen.findByRole("button", { name: "Indicaciones" }));
    const secBody = screen.getByLabelText("Contenido de Indicaciones");
    fireEvent.change(secBody, { target: { value: "Inmunización activa en perros y gatos." } });

    fireEvent.click(screen.getByRole("tab", { name: "Código" }));
    expect(screen.getByLabelText<HTMLTextAreaElement>("Descripción completa").value).toContain("## Indicaciones");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Descripción completa").value).toContain("Inmunización activa en perros y gatos.");

    /* Abre la vista previa de los cambios desde la barra lateral Publicar. */
    fireEvent.click(screen.getByRole("button", { name: "Vista previa de los cambios" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Inmunización activa en perros y gatos.")).toBeInTheDocument();
  });

  it("categorías: se crean y se borran con confirmación desde Productos", async () => {
    let cats = [{ nombre: "Cardiológicos", productos: 3 }, { nombre: "Oftálmicos", productos: 1 }];
    const calls = mockAdmin({
      "/api/admin/productos": list(),
      "/api/admin/categorias": (m: string, b: { nombre: string }) => (m === "POST" ? (cats = [...cats, { nombre: b.nombre, productos: 0 }]) : cats),
      ["/api/admin/categorias/" + encodeURIComponent("Cardiológicos")]: () => (cats = cats.slice(1)),
    });
    session.login("admin");
    renderApp("/admin/productos");
    fireEvent.click(await screen.findByRole("button", { name: "Categorías" }));
    const d = within(await screen.findByRole("dialog"));
    fireEvent.change(await d.findByLabelText("Nueva categoría"), { target: { value: " Dermatológicos " } });
    fireEvent.click(d.getByRole("button", { name: "Agregar" }));
    expect(await d.findByText("Dermatológicos")).toBeInTheDocument();
    expect(sent(calls, "POST", "/api/admin/categorias")).toEqual([{ nombre: "Dermatológicos" }]);
    fireEvent.click(d.getByRole("button", { name: "Borrar · Cardiológicos" }));
    expect(d.getByText("¿Borrar Cardiológicos? Productos que la tienen: 3. No se borran, solo la pierden.")).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === "DELETE")).toBe(false);
    fireEvent.click(d.getByRole("button", { name: "Borrar categoría" }));
    await waitFor(() => expect(d.queryByText("Cardiológicos")).toBeNull());
    /* En inglés no quedan textos sin traducir (los nombres nuevos los escribe el equipo). */
    clearMissing();
    act(() => session.setLang("en"));
    fireEvent.click(d.getByRole("button", { name: /^Delete · Oftálmicos/ }));
    expect(d.getByRole("button", { name: "Delete category" })).toBeInTheDocument();
    expect(getMissing().filter((m) => m !== "Dermatológicos")).toEqual([]);
  });

  it("editor: crea una categoría sin salir y la deja marcada; permite dejar el producto sin categoría", async () => {
    const calls = mockAdmin({ "/api/admin/productos": list(), "/api/admin/productos/kiroftal": ITEMS[0], "/api/admin/categorias": () => [] });
    session.login("admin");
    renderApp("/admin/productos/editar/kiroftal");
    const principal = await screen.findByLabelText("Categoría principal");
    fireEvent.change(principal, { target: { value: "" } });
    expect(principal).toHaveDisplayValue("Sin categoría");
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/productos/kiroftal")).toHaveLength(1));
    expect(sent(calls, "PATCH", "/api/admin/productos/kiroftal")[0]).toMatchObject({ cat: "", categories: [] });
    fireEvent.change(screen.getByLabelText("Nueva categoría"), { target: { value: "Dermatológicos" } });
    fireEvent.keyDown(screen.getByLabelText("Nueva categoría"), { key: "Enter" });
    await waitFor(() => expect(sent(calls, "POST", "/api/admin/categorias")).toEqual([{ nombre: "Dermatológicos" }]));
  });
});
