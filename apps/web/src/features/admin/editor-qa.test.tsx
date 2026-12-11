/* Hallazgos 5 y 7 del dictamen de QA: pendientes del 409 al publicar y borrar módulo desde el editor. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { editorIssues, type EditorCourseCreateRequest } from "@kiron/shared";
import { renderApp } from "../../test/utils";
import { COURSE_LIST, DASHBOARD, editorServer, mockAdmin, sent, SETTINGS, verifs } from "./testing";

const BASE = {
  "/api/admin/tablero": DASHBOARD,
  "/api/admin/cursos": COURSE_LIST,
  "/api/admin/medicos/verificaciones": verifs(),
  "/api/admin/academia/ajustes": SETTINGS,
};

const NEW: EditorCourseCreateRequest = {
  titulo: "Curso",
  tituloEn: "Course",
  tipo: "Curso",
  categoria: "Odontología",
  instructor: "MVZ",
  nivel: "Básico",
  precioRegular: 0,
  precio: 0,
  modulos: [
    { nombre: "M1", lecciones: 1 },
    { nombre: "M2", lecciones: 1 },
  ],
};

describe("editor: 409 al publicar", () => {
  it("muestra los pendientes que manda el servidor en el cuerpo del 409", async () => {
    const srv = editorServer();
    mockAdmin({ ...BASE, ...srv.routes });
    srv.routes["/api/admin/editor/cursos"]!("POST", NEW);
    /* Curso completo en la copia local: sin pendientes, así que el editor sí llama a publicar. */
    const c = srv.get()!;
    for (const m of c.modulos) for (const l of m.lecciones) Object.assign(l, { video: { lib: "1", vid: "x" }, dur: "10:00" });
    c.examen.habilitado = true;
    c.examen.preguntas.push({ tipo: "om", texto: "P", puntos: 1, requerida: true, mezclar: false, explicacion: "", opciones: ["A", "B"], correctas: [0], pares: [], modelo: "" });
    expect(editorIssues(c)).toEqual([]);
    const pendiente = "El examen final no tiene preguntas que se califiquen solas";
    const inner = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input).endsWith("/abc123/publicar")
          ? new Response(JSON.stringify({ error: "El curso tiene pendientes antes de publicarse", pendientes: [pendiente] }), { status: 409, headers: { "Content-Type": "application/json" } })
          : inner(input, init),
      ),
    );
    renderApp("/admin/academia/editor/abc123/0/0");
    fireEvent.click(await screen.findByRole("button", { name: "Publicar curso" }));
    const dialog = await screen.findByRole("dialog", { name: "Antes de publicar" });
    expect(within(dialog).getByText(pendiente)).toBeInTheDocument();
  });
});

describe("editor: agregar/borrar módulos, quitar examen y programar fechas", () => {
  it("permite agregar y borrar módulos, quitar examen y programar fechas del examen", async () => {
    const srv = editorServer();
    const calls = mockAdmin({
      ...BASE,
      ...srv.routes,
      "/api/admin/editor/cursos/abc123/modulos": (m: string, body?: unknown) => {
        const c = srv.get()!;
        if (m === "POST") {
          const nombre = (body as { nombre?: string } | undefined)?.nombre || `Módulo ${c.modulos.length + 1}`;
          c.modulos.push({ nombre, lecciones: [{ titulo: "Lección 1", video: { lib: "", vid: "" }, dur: "", adjuntos: [], desbloqueo: "" }] });
        }
        return { curso: c, pendientes: editorIssues(c) };
      },
      "/api/admin/editor/cursos/abc123/modulos/1": (m: string) => {
        const c = srv.get()!;
        if (m === "DELETE") c.modulos.splice(1, 1);
        return { curso: c, pendientes: editorIssues(c) };
      },
    });
    srv.routes["/api/admin/editor/cursos"]!("POST", NEW);
    srv.get()!.examen.habilitado = true;
    renderApp("/admin/academia/editor/abc123/examen/0");
    expect(await screen.findByRole("switch", { name: "Habilitar examen" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: /Agregar módulo/ })).toBeInTheDocument();

    /* Borrar módulo 2 cuando hay más de 1 módulo; al quedar 1, ya no se muestra el botón. */
    fireEvent.click(screen.getByRole("button", { name: "Borrar módulo 2" }));
    const dialog = await screen.findByRole("dialog", { name: "Borrar módulo" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Borrar módulo" }));
    await waitFor(() => expect(sent(calls, "DELETE", "/api/admin/editor/cursos/abc123/modulos/1")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Borrar módulo/ })).toBeNull());

    /* Programar fecha de cierre y quitar examen desde el botón de la cabecera. */
    fireEvent.change(screen.getByLabelText("Se cierra el"), { target: { value: "2027-02-28" } });
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/editor/cursos/abc123/examen").at(-1)).toEqual({ cierre: "2027-02-28" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Quitar examen" })[0]!);
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/editor/cursos/abc123/examen").at(-1)).toEqual({ habilitado: false }));
    expect(await screen.findByRole("button", { name: "Agregar examen" })).toBeInTheDocument();

    /* Agregar un nuevo módulo al temario. */
    fireEvent.click(screen.getByRole("button", { name: /Agregar módulo/ }));
    await waitFor(() => expect(sent(calls, "POST", "/api/admin/editor/cursos/abc123/modulos")).toEqual([{ nombre: "Módulo 2" }]));
    expect(await screen.findByLabelText("Nombre del módulo 2")).toHaveValue("Módulo 2");
  });

  it("muestra Pasar a borrador en un curso publicado y cambia su estado desde el editor", async () => {
    const srv = editorServer();
    const calls = mockAdmin({
      ...BASE,
      ...srv.routes,
      "/api/admin/editor/cursos/abc123": (m: string, body?: unknown) => {
        const c = srv.get()!;
        if (m === "PATCH" && body && typeof body === "object" && "estado" in body) {
          c.estado = (body as { estado: typeof c.estado }).estado;
        }
        return { curso: c, pendientes: editorIssues(c) };
      },
    });
    srv.routes["/api/admin/editor/cursos"]!("POST", NEW);
    srv.get()!.estado = "publicado";
    renderApp("/admin/academia/editor/abc123/0/0");
    const draftBtn = await screen.findByRole("button", { name: /Pasar a borrador/ });
    fireEvent.click(draftBtn);
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/editor/cursos/abc123")).toEqual([{ estado: "borrador" }]));
    expect(await screen.findByRole("button", { name: /Publicar curso/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pasar a borrador/ })).toBeNull();
  });
});

describe("webinars: asistentes del historial de ejemplo (hallazgos 6 y 9)", () => {
  it("muestra 'Ver asistentes' en las filas de ejemplo y exporta un CSV con fórmulas neutralizadas", async () => {
    const blobs: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(Object.create(URL), { createObjectURL: (b: Blob) => (blobs.push(b), "blob:x"), revokeObjectURL: () => {} }));
    HTMLAnchorElement.prototype.click = () => {};
    mockAdmin({
      ...BASE,
      "/api/admin/webinars": {
        nuevos: [],
        historial: [
          { slug: "proximo", titulo: "Webinar", fecha: "15/12/2026", estado: "Próximo", registrados: 418, asistentes: null },
          { slug: "ejemplo-2026-11-12", titulo: "Webinar anterior · ejemplo 1", fecha: "12/11/2026", estado: "Concluido", registrados: 512, asistentes: 342 },
        ],
        cloudflare: true,
        landingBase: "http://localhost:5173/webinar/",
      },
      "/api/admin/webinars/ejemplo-2026-11-12/asistentes": ["=HYPERLINK(\"http://x\")", "MVZ Paola Ruiz"],
    });
    renderApp("/admin/webinars");
    /* Los webinars concluidos están en la pestaña Pasados. */
    fireEvent.click(await screen.findByRole("tab", { name: /Pasados/ }));
    const row = (await screen.findByText("Webinar anterior · ejemplo 1")).closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: /Ver asistentes/ }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("MVZ Paola Ruiz")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /Exportar lista/ }));
    expect(blobs).toHaveLength(1);
    /* Blob.text() quita el BOM al decodificar: se revisa aparte en los bytes. */
    expect([...new Uint8Array(await blobs[0]!.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await blobs[0]!.text()).toBe(`"Nombre"\n"'=HYPERLINK(""http://x"")"\n"MVZ Paola Ruiz"\n`);
  });
});

describe("ajustes no aplicados por el servidor", () => {
  it("expira queda deshabilitado y marcado como Próximamente; pct también se marca", async () => {
    mockAdmin(BASE);
    renderApp("/admin/academia/ajustes");
    const sw = await screen.findByRole("switch", { name: "Expiración de la inscripción" });
    expect(sw).toBeDisabled();
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(screen.getAllByText("Próximamente").length).toBe(2);
    expect(screen.getByText("Porcentaje configurable: Próximamente. Hoy siempre es 100 %.")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Modo enfoque" })).not.toBeDisabled();
  });
});
