import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CATALOG, PRODUCTS } from "../../test/fixtures";
import { mockFetch, renderApp } from "../../test/utils";
import { numerosDePagina, POR_PAGINA } from "./Catalogo";
import { ALL, catsConProductos, countByCat, filterFromParams, filterProducts, type CatalogFilter } from "./catalog";

const base: CatalogFilter = { cat: ALL, q: "", sort: "rel" };
const names = (f: Partial<CatalogFilter>) => filterProducts(PRODUCTS, { ...base, ...f }).map((p) => p.slug);

describe("filtro del catálogo", () => {
  it("filtra por clasificación", () => {
    expect(names({ cat: "Oftálmicos" })).toEqual(["kiroftal", "vibix"]);
    expect(countByCat(PRODUCTS, "Oftálmicos")).toBe(2);
    expect(countByCat(PRODUCTS, ALL)).toBe(PRODUCTS.length);
  });

  it("cuenta y filtra también por categorías adicionales; una categoría vacía no se ofrece", () => {
    const lista = [{ ...PRODUCTS[0]!, cat: "Oftálmicos", categories: ["Nueva"] }, { ...PRODUCTS[3]!, cat: "", categories: [] }];
    expect(filterProducts(lista, { ...base, cat: "Nueva" })).toHaveLength(1);
    expect(countByCat(lista, "Nueva")).toBe(1);
    expect(catsConProductos(["Oftálmicos", "Nueva", "Vacía"], lista)).toEqual(["Oftálmicos", "Nueva"]);
  });

  it("busca sin acentos ni mayúsculas en nombre, clasificación, principio activo e indicaciones", () => {
    expect(names({ q: "oftalmicos" })).toEqual(["kiroftal", "vibix"]);
    expect(names({ q: "ANTISEPTICO" })).toEqual(["antiseptico"]);
    expect(names({ q: "ciclosporina" })).toEqual(["kiroftal"]);
    expect(names({ q: "nematodos" })).toEqual(["kir-anthel"]);
    expect(names({ q: "no existe" })).toEqual([]);
  });

  it("combina búsqueda y clasificación y ordena por nombre o novedades", () => {
    expect(names({ q: "kir", cat: "Endoparasiticidas" })).toEqual(["kir-anthel"]);
    expect(names({ sort: "az" })[0]).toBe("antiseptico");
    const nuevos = filterProducts(PRODUCTS, { ...base, sort: "new" }).slice(0, 2);
    expect(nuevos.every((p) => p.isNew)).toBe(true);
  });

  it("lee ?cat, ?q y ?focus como el demo", () => {
    const last: CatalogFilter = { cat: "Oftálmicos", q: "vibix", sort: "az" };
    expect(filterFromParams(new URLSearchParams("cat=Biológicos"), last)).toEqual({ cat: "Biológicos", q: "", sort: "az" });
    expect(filterFromParams(new URLSearchParams("q=kir"), last)).toEqual({ cat: ALL, q: "kir", sort: "az" });
    expect(filterFromParams(new URLSearchParams("focus=1"), last)).toEqual(last);
    expect(filterFromParams(new URLSearchParams(""), last)).toEqual({ cat: ALL, q: "", sort: "az" });
  });
});

describe("página /productos", () => {
  it("muestra los productos de la API y anuncia el conteo con aria-live", async () => {
    mockFetch();
    renderApp("/productos");
    const count = await screen.findByText(`${PRODUCTS.length} productos`);
    expect(count.closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
    expect(within(document.getElementById("pgrid")!).getAllByRole("link")).toHaveLength(PRODUCTS.length);
  });

  it("filtra al escribir y al elegir una clasificación; muestra el estado vacío", async () => {
    mockFetch();
    renderApp("/productos");
    await screen.findByText(`${PRODUCTS.length} productos`);
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar productos" }), { target: { value: "oftalmicos" } });
    expect(document.getElementById("rcount")).toHaveTextContent("2 productos para “oftalmicos”");
    fireEvent.click(screen.getByRole("radio", { name: /Endoparasiticidas/ }));
    expect(screen.getByText(/No encontramos productos con ese criterio/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "limpia los filtros" }));
    await waitFor(() => expect(document.getElementById("rcount")).toHaveTextContent(`${PRODUCTS.length} productos`));
  });

  it("aplica ?cat desde la URL", async () => {
    mockFetch();
    renderApp(`/productos?cat=${encodeURIComponent("Oftálmicos")}`);
    await waitFor(() => expect(document.getElementById("rcount")).toHaveTextContent("2 productos en Oftálmicos"));
    expect(screen.getByRole("radio", { name: /Oftálmicos/ })).toBeChecked();
  });
});

describe("paginación del catálogo", () => {
  it("números de página con … cuando son muchas", () => {
    expect(numerosDePagina(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(numerosDePagina(5, 12)).toEqual([1, "…", 4, 5, 6, "…", 12]);
    expect(numerosDePagina(1, 12)).toEqual([1, 2, "…", 12]);
  });

  it("muestra 24 por página, cambia de página y vuelve a la 1 al filtrar", async () => {
    const muchos = Array.from({ length: 30 }, (_, i) => ({ ...PRODUCTS[i % PRODUCTS.length]!, slug: `p-${i}`, name: `Producto ${i}` }));
    mockFetch({ ...CATALOG, "/api/productos": muchos });
    renderApp("/productos");
    await screen.findByText("30 productos");
    const grid = () => within(document.getElementById("pgrid")!).getAllByRole("link");
    expect(grid()).toHaveLength(POR_PAGINA);
    expect(screen.getByText("Mostrando 1–24 de 30")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Página 2" }));
    expect(grid()).toHaveLength(6);
    expect(screen.getByRole("button", { name: "Página 2" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar productos" }), { target: { value: "producto" } });
    await waitFor(() => expect(grid()).toHaveLength(POR_PAGINA));
    expect(screen.getByRole("button", { name: "Página 1" })).toHaveAttribute("aria-current", "page");
  });
});
