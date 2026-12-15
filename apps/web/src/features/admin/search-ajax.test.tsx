import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useApi } from "../../lib/api";
import { mockFetch } from "../../test/utils";
import { BuscadorInicio } from "../sitio/HomeSecciones";
import { SearchBox } from "./common";

afterEach(() => {
  vi.useRealTimers();
});

describe("SearchBox (búsqueda AJAX en vivo)", () => {
  it("dispara onSearch automáticamente con debounce sin pulsar buscar y agrupa teclas rápidas", () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    render(<SearchBox value="" placeholder="Buscar nombre o correo" onSearch={onSearch} delay={250} />);

    const input = screen.getByRole("textbox", { name: "Buscar nombre o correo" });
    fireEvent.change(input, { target: { value: "a" } });
    act(() => vi.advanceTimersByTime(100));
    fireEvent.change(input, { target: { value: "an" } });
    act(() => vi.advanceTimersByTime(100));
    fireEvent.change(input, { target: { value: "ana" } });
    expect(onSearch).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(250));
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith("ana");
  });

  it("limpia de inmediato al pulsar el botón × sin esperar el debounce", () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    render(<SearchBox value="ana" placeholder="Buscar nombre o correo" onSearch={onSearch} delay={250} />);

    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith("");
    expect(screen.getByRole("textbox", { name: "Buscar nombre o correo" })).toHaveValue("");
  });
});

function LiveListProbe({ q }: { q: string }) {
  const path = q ? `/admin/academia/alumnos?q=${encodeURIComponent(q)}` : "/admin/academia/alumnos";
  const { data, loading } = useApi<string[]>(path);
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="items">{data ? data.join(",") : "VACIO"}</span>
    </div>
  );
}

describe("useApi conserva resultados previos al cambiar parámetros de búsqueda", () => {
  it("mantiene los datos visibles mientras revalida una nueva consulta sobre el mismo endpoint", async () => {
    let resolveSecond: ((v: Response) => void) | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("q=ana")) {
          return new Promise<Response>((res) => {
            resolveSecond = res;
          });
        }
        return Promise.resolve(new Response(JSON.stringify(["Ana", "Beto"]), { status: 200, headers: { "Content-Type": "application/json" } }));
      }),
    );

    const { rerender } = render(<LiveListProbe q="" />);
    expect(await screen.findByText("Ana,Beto")).toBeInTheDocument();

    rerender(<LiveListProbe q="ana" />);
    expect(screen.getByTestId("loading")).toHaveTextContent("true");
    expect(screen.getByTestId("items")).toHaveTextContent("Ana,Beto");

    await act(async () => {
      resolveSecond?.(new Response(JSON.stringify(["Ana"]), { status: 200, headers: { "Content-Type": "application/json" } }));
    });
    await waitFor(() => expect(screen.getByTestId("items")).toHaveTextContent("Ana"));
    expect(screen.getByTestId("loading")).toHaveTextContent("false");
  });
});

describe("BuscadorInicio (sugerencias AJAX en vivo)", () => {
  it("carga productos al escribir y muestra sugerencias sin pulsar Buscar", async () => {
    const calls = mockFetch({
      "/api/productos": [
        { slug: "kiroftal", name: "KirOftal Gotas", cat: "Oftálmicos", active: "Ciprofloxacino", imgs: [] },
        { slug: "vibix", name: "Vibix", cat: "Cardiológicos", active: "Pimobendán", imgs: [] },
      ],
    });
    render(
      <MemoryRouter>
        <BuscadorInicio />
      </MemoryRouter>,
    );
    expect(calls).toHaveLength(0);

    const input = screen.getByLabelText("Busca por producto o clasificación");
    fireEvent.change(input, { target: { value: "kiroftal" } });

    expect(await screen.findByRole("option", { name: /KirOftal Gotas/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Vibix/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Ver todos los resultados \(1\)/ })).toHaveAttribute("href", "/productos?q=kiroftal");
  });
});
