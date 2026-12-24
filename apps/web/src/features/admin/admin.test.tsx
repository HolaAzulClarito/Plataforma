import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getSession, session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { COURSE_LIST, DASHBOARD, editorServer, enrollments, mockAdmin, rewards, RULES, sent, SETTINGS, verifs } from "./testing";

/* Confirma la acción en el diálogo de arriba (QA 24/12/2026: confirmaciones antes de acciones con efecto). */
const confirmar = async (name: string) => {
  const arriba = (await screen.findAllByRole("dialog")).at(-1)!;
  fireEvent.click(await within(arriba).findByRole("button", { name }));
};

const where = () => screen.getByTestId("location").textContent;
const toastText = () => document.querySelector(".toast .msg")?.textContent ?? "";

const BASE = {
  "/api/admin/tablero": DASHBOARD,
  "/api/admin/cursos": COURSE_LIST,
  "/api/admin/medicos/verificaciones": verifs(),
};

describe("acceso al administrador", () => {
  it("un médico que entra a /admin cambia a la sesión simulada de administrador (como el demo)", async () => {
    mockAdmin(BASE);
    session.login("mvz");
    renderApp("/admin");
    await waitFor(() => expect(getSession().role).toBe("admin"));
    expect(await screen.findByRole("heading", { level: 1, name: "Tablero" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Administrador" })).toBeInTheDocument();
    /* Sin contador de pendientes en Usuarios. */
    expect(screen.getByRole("link", { name: "Usuarios" })).toBeInTheDocument();
    expect(screen.queryByLabelText("1 pendientes")).toBeNull();
  });

  it("sin Páginas en el menú; Panel de usuario lleva al panel del médico y desde ahí se vuelve al administrador", async () => {
    mockAdmin(BASE);
    session.login("admin");
    renderApp("/admin");
    expect(await screen.findByRole("heading", { level: 1, name: "Tablero" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Páginas" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Panel de usuario" }));
    await waitFor(() => expect(where()).toBe("/panel"));
    expect(getSession()).toMatchObject({ role: "mvz", comoMedico: true });
    fireEvent.click(await screen.findByRole("button", { name: "Panel de administrador" }));
    await waitFor(() => expect(where()).toBe("/admin"));
    expect(getSession()).toMatchObject({ role: "admin", comoMedico: false });
  });

  it("Salir cierra la sesión y vuelve al inicio", async () => {
    mockAdmin(BASE);
    renderApp("/admin/club");
    fireEvent.click(await screen.findByRole("button", { name: "Salir" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Cerrar sesión" })).getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(where()).toBe("/"));
    expect(getSession().role).toBeNull();
  });
});

describe("médicos", () => {
  it("aprobar una cédula la envía a la API y la marca como verificada", async () => {
    let list = verifs();
    const calls = mockAdmin({
      ...BASE,
      "/api/admin/medicos/verificaciones": () => list,
      "/api/admin/medicos/verificaciones/1/aprobar": (m: string) => {
        if (m === "POST") list = list.map((v) => (v.id === 1 ? { ...v, verificado: true } : v));
        return list[0];
      },
    });
    renderApp("/admin/medicos");
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar · Dr. Andrés Salinas" }));
    await confirmar("Aprobar cédula");
    await waitFor(() => expect(sent(calls, "POST", "/api/admin/medicos/verificaciones/1/aprobar")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Aprobar · Dr. Andrés Salinas" })).toBeNull());
    expect(screen.getAllByText("Verificado")).toHaveLength(2);
    expect(toastText()).toContain("Dr. Andrés Salinas · verificado");
  });
});

describe("inscripciones", () => {
  it("aprueba una pendiente y cancela una aprobada", async () => {
    let data = enrollments();
    const patch = (id: number) => (m: string, b: unknown) => {
      if (m === "PATCH") data = { ...data, items: data.items.map((e) => (e.id === id ? { ...e, st: (b as { estado: typeof e.st }).estado } : e)) };
      return data.items.find((e) => e.id === id);
    };
    const calls = mockAdmin({
      ...BASE,
      "/api/admin/inscripciones": () => data,
      "/api/admin/inscripciones/7": patch(7),
      "/api/admin/inscripciones/8": patch(8),
    });
    renderApp("/admin/academia/inscripciones");
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar · Dr. Andrés Salinas · Bloque 1 · Oftalmología y otitis" }));
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/inscripciones/7")).toEqual([{ estado: "approved" }]));
    await waitFor(() => expect(toastText()).toBe("Inscripción aprobada. El alumno ya ve el curso en su panel."));

    fireEvent.click(screen.getByRole("button", { name: "Cancelar · MVZ Paola Ruiz · Temas selectos de odontología" }));
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/inscripciones/8")).toEqual([{ estado: "cancelled" }]));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancelar · MVZ Paola Ruiz · Temas selectos de odontología" })).toBeNull());
    expect(toastText()).toBe("Inscripción cancelada. El alumno pierde el acceso; sus certificados se conservan.");
  });

  it("las acciones en lote envían los ids seleccionados", async () => {
    const calls = mockAdmin({ ...BASE, "/api/admin/inscripciones": enrollments(), "/api/admin/inscripciones/lote": { actualizadas: 2 } });
    renderApp("/admin/academia/inscripciones");
    fireEvent.click(await screen.findByRole("checkbox", { name: /Seleccionar los 2 resultados/ }));
    expect(screen.getByText("2 seleccionadas")).toBeInTheDocument();
    const bar = document.getElementById("bulkE")!;
    fireEvent.click(within(bar).getByRole("button", { name: "Aprobar" }));
    await confirmar("Aprobar");
    await waitFor(() => expect(sent(calls, "POST", "/api/admin/inscripciones/lote")).toEqual([{ ids: [7, 8], estado: "approved" }]));
  });
});

describe("alumnos e inscripción manual", () => {
  const ALUMNOS = [
    { nombre: "MVZ Paola Ruiz", correo: "paola.ruiz@correo-ejemplo.mx", registro: "02/02/2025", cursos: 2 },
    { nombre: "Dr. Andrés Salinas", correo: "andres.salinas@correo-ejemplo.mx", registro: "10/11/2026", cursos: 1 },
  ];
  const DETALLE = {
    nombre: "MVZ Paola Ruiz",
    correo: "paola.ruiz@correo-ejemplo.mx",
    registro: "02/02/2025",
    cursos: [
      {
        s: "odontologia",
        titulo: "Temas selectos de odontología",
        inscripcion: "approved",
        inscrito: "03/02/2025",
        avance: 80,
        nota: 9.2,
        estado: "Aprobado",
        intentosMax: 3,
        ultimoAcceso: "20/11/2026",
        folio: "KI-2026-000123",
        intentos: [
          { id: 1, n: 1, f: "10/11/2026", nota: 5.4, ok: false, enCurso: false },
          { id: 2, n: 2, f: "12/11/2026", nota: 9.2, ok: true, enCurso: false },
        ],
      },
      { s: "oftalmologia", titulo: "Bloque 1 · Oftalmología y otitis", inscripcion: "pending", inscrito: "25/11/2026", avance: null, nota: null, estado: null, intentosMax: null, ultimoAcceso: null, folio: null, intentos: [] },
    ],
  };
  const routes = {
    ...BASE,
    "/api/admin/academia/alumnos": ALUMNOS,
    "/api/admin/academia/alumnos/detalle": DETALLE,
    "/api/admin/inscripciones": (m: string, b: unknown) =>
      m === "POST"
        ? { inscritas: (b as { correos: string[] }).correos.map((c, i) => ({ id: i + 1, u: c, s: "odontologia", st: "approved", f: "26/11/2026", por: "Equipo Kirón" })) }
        : enrollments(),
  };

  it("Alumnos ya no tiene grupos, inscripción masiva ni inscripción manual", async () => {
    mockAdmin(routes);
    renderApp("/admin/academia/alumnos");
    expect(await screen.findByRole("button", { name: "Ver alumno · MVZ Paola Ruiz" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Alumnos" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("button", { name: "Inscripción manual" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Inscribir a un curso/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Inscribir seleccionados" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Inscripción masiva" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Grupos" })).toBeNull();
  });

  it("Ver alumno muestra datos generales, cursos, avance, calificación e intentos", async () => {
    const calls = mockAdmin(routes);
    renderApp("/admin/academia/alumnos");
    fireEvent.click(await screen.findByRole("button", { name: "Ver alumno · MVZ Paola Ruiz" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Temas selectos de odontología")).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes("/api/admin/academia/alumnos/detalle?correo=paola.ruiz%40correo-ejemplo.mx"))).toBe(true);
    expect(within(dialog).getByText("Datos generales")).toBeInTheDocument();
    expect(within(dialog).getByText("02/02/2025")).toBeInTheDocument();
    expect(within(dialog).getByText("Folio KI-2026-000123")).toBeInTheDocument();
    expect(within(dialog).getByText("2 de 3")).toBeInTheDocument();
    const intentos = within(dialog).getByRole("table", { name: "Historial de intentos · Temas selectos de odontología" });
    expect(within(intentos).getAllByRole("row")).toHaveLength(3);
    expect(within(intentos).getByText("No aprobado")).toBeInTheDocument();
    expect(within(dialog).getByText("Pendiente")).toBeInTheDocument();
  });

  it("Inscripciones abre el modal de Inscripción manual, busca estudiante e inscribe", async () => {
    const calls = mockAdmin(routes);
    renderApp("/admin/academia/inscripciones");
    fireEvent.click(await screen.findByRole("button", { name: "Inscripción manual" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Curso"), { target: { value: "odontologia" } });
    fireEvent.change(within(dialog).getByLabelText("Fecha de baja (opcional)"), { target: { value: "2026-12-31" } });
    fireEvent.change(within(dialog).getByLabelText("Estudiante"), { target: { value: "paola" } });
    fireEvent.click(await within(dialog).findByRole("checkbox", { name: /MVZ Paola Ruiz/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Inscribir ahora" }));
    await waitFor(() =>
      expect(sent(calls, "POST", "/api/admin/inscripciones")).toEqual([
        { curso: "odontologia", correos: ["paola.ruiz@correo-ejemplo.mx"], venceEl: "2026-12-31" },
      ]),
    );
  });

  it("Alumnos distingue acceso vigente vs histórico y permite desactivar el acceso desde la ficha (K-14)", async () => {
    let active = true;
    const calls = mockAdmin({
      ...BASE,
      "/api/admin/academia/alumnos": [{ nombre: "MVZ Paola Ruiz", correo: "paola.ruiz@correo-ejemplo.mx", registro: "01/02/2026", cursos: 1 }],
      "/api/admin/academia/alumnos/detalle": () => ({
        nombre: "MVZ Paola Ruiz",
        correo: "paola.ruiz@correo-ejemplo.mx",
        registro: "01/02/2026",
        cursos: [
          {
            inscripcionId: 8,
            s: "odontologia",
            titulo: "Temas selectos de odontología",
            inscripcion: active ? "approved" : "cancelled",
            accesoActivo: active,
            venceEl: "2026-12-31",
            motivoInactivo: active ? null : "cancelado",
            inscrito: "02/11/2026",
            avance: 100,
            nota: 9.5,
            estado: "Aprobado",
            intentosMax: 3,
            ultimoAcceso: "10/11/2026",
            folio: "KI-2026-000111",
            intentos: [{ id: 1, n: 1, f: "10/11/2026", nota: 9.5, ok: true, enCurso: false }],
          },
          {
            inscripcionId: 9,
            s: "oftalmologia",
            titulo: "Bloque 1 · Oftalmología y otitis",
            inscripcion: "approved",
            accesoActivo: false,
            venceEl: "2026-10-01",
            motivoInactivo: "vencido",
            inscrito: "01/08/2026",
            avance: 100,
            nota: 8.8,
            estado: "Aprobado",
            intentosMax: 2,
            ultimoAcceso: "25/09/2026",
            folio: "KI-2026-000099",
            intentos: [],
          },
        ],
      }),
      "/api/admin/inscripciones/8": (_m: string, b: unknown) => {
        if ((b as { estado?: string })?.estado === "cancelled") active = false;
        return { id: 8, u: "MVZ Paola Ruiz", s: "odontologia", st: "cancelled", f: "02/11/2026", por: "Equipo Kirón" };
      },
    });
    renderApp("/admin/academia/alumnos");
    fireEvent.click(await screen.findByRole("button", { name: "Ver alumno · MVZ Paola Ruiz" }));
    const dialog = await screen.findByRole("dialog", { name: "Detalle del alumno" });
    expect(await within(dialog).findByText("Acceso vigente (1)")).toBeInTheDocument();
    expect(within(dialog).getByText("Histórico de inscripciones (1)")).toBeInTheDocument();
    expect(within(dialog).getByText("Folio KI-2026-000099")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Desactivar acceso · Temas selectos de odontología" }));
    /* QA 24/12/2026: la confirmación se abre encima del detalle sin cerrarlo. */
    await confirmar("Desactivar acceso");
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/inscripciones/8")).toEqual([{ estado: "cancelled" }]));
    await waitFor(() => expect(within(dialog).getByText("Acceso vigente (0)")).toBeInTheDocument());
    expect(within(dialog).getByText("Histórico de inscripciones (2)")).toBeInTheDocument();
    expect(within(dialog).getByText("Folio KI-2026-000111")).toBeInTheDocument();
  });
});

describe("intentos y módulo de exámenes", () => {
  it("ya no muestra la pestaña Exámenes y permite borrar un intento para iniciar un nuevo examen", async () => {
    let list = [
      { id: 12, u: "Dr. Andrés Salinas", nombre: "Dr. Andrés Salinas", s: "oftalmologia", titulo: "Oftalmología", n: 1, f: "09/12/2026", nota: 6.0, ok: false, t: 310, conDetalle: true },
    ];
    const calls = mockAdmin({
      ...BASE,
      "/api/admin/academia/intentos": () => list,
      "/api/admin/academia/intentos/12": (m: string) => {
        if (m === "DELETE") list = [];
        return null;
      },
    });
    renderApp("/admin/academia/intentos");
    expect(await screen.findByText("Dr. Andrés Salinas")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Exámenes" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Borrar intento · Dr. Andrés Salinas · Intento 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Borrar intento" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Borrar intento" }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === "DELETE" && c.url === "/api/admin/academia/intentos/12")).toBe(true));
    await waitFor(() => expect(screen.queryByText("Dr. Andrés Salinas")).toBeNull());
  });
});

describe("ajustes globales", () => {
  it("guardar un ajuste lo envía a la API y actualiza el switch", async () => {
    let gs = { ...SETTINGS };
    const calls = mockAdmin({
      ...BASE,
      "/api/admin/academia/ajustes": (m: string, b: unknown) => {
        if (m === "PATCH") gs = { ...gs, ...(b as object) };
        return gs;
      },
    });
    renderApp("/admin/academia/ajustes");
    const sw = await screen.findByRole("switch", { name: "Modo enfoque" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    fireEvent.click(sw);
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/academia/ajustes")).toEqual([{ enfoque: true }]));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Modo enfoque" })).toHaveAttribute("aria-checked", "true"));
    expect(toastText()).toBe("Ajuste guardado para todos los cursos");
  });
});

describe("Club MVZ", () => {
  it("agrega y quita un premio", async () => {
    let list = rewards();
    const calls = mockAdmin({
      ...BASE,
      "/api/club/reglas": RULES,
      "/api/club/premios": () => list,
      "/api/admin/club/premios": (_m: string, b: unknown) => {
        const r = { id: "diplomado-felino", icono: "gift", ...(b as { nombre: string; puntos: number }) };
        list = [...list, r];
        return r;
      },
      "/api/admin/club/premios/kit-clinico": () => {
        list = list.filter((r) => r.id !== "kit-clinico");
        return null;
      },
    });
    renderApp("/admin/club");
    fireEvent.change(await screen.findByLabelText("Premio"), { target: { value: "Diplomado Medicina Interna Felina" } });
    fireEvent.change(screen.getByLabelText("Puntos necesarios"), { target: { value: "2500" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar premio" }));
    await waitFor(() => expect(sent(calls, "POST", "/api/admin/club/premios")).toEqual([{ nombre: "Diplomado Medicina Interna Felina", puntos: 2500 }]));
    expect(await screen.findByText("Diplomado Medicina Interna Felina")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Quitar · Kit clínico de muestras" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Quitar premio" })).getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === "DELETE" && c.url === "/api/admin/club/premios/kit-clinico")).toBe(true));
    await waitFor(() => expect(screen.queryByText("Kit clínico de muestras")).toBeNull());
  });

  it("edita un premio existente con fecha de vencimiento", async () => {
    let list = rewards();
    const calls = mockAdmin({
      ...BASE,
      "/api/club/reglas": RULES,
      "/api/club/premios": () => list,
      "/api/admin/club/premios/kit-clinico": (_m: string, b: unknown) => {
        list = list.map((r) => (r.id === "kit-clinico" ? { ...r, ...(b as Record<string, unknown>) } : r));
        return list.find((r) => r.id === "kit-clinico");
      },
    });
    renderApp("/admin/club");
    fireEvent.click(await screen.findByRole("button", { name: "Editar · Kit clínico de muestras" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar premio" });
    fireEvent.change(within(dialog).getByLabelText("Nombre del premio"), { target: { value: "Kit clínico 2026" } });
    fireEvent.change(within(dialog).getByLabelText("Fecha de vencimiento (opcional)"), { target: { value: "2027-03-15" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(sent(calls, "PATCH", "/api/admin/club/premios/kit-clinico").at(-1)).toMatchObject({ nombre: "Kit clínico 2026", venceEl: "2027-03-15" }),
    );
    expect(await screen.findByText("Kit clínico 2026")).toBeInTheDocument();
  });

  it("cambiar los puntos de una regla la guarda al salir del campo", async () => {
    const calls = mockAdmin({ ...BASE, "/api/club/reglas": RULES, "/api/club/premios": rewards(), "/api/admin/club/reglas/leccion": { ...RULES[1], puntos: 30 } });
    renderApp("/admin/club");
    const input = await screen.findByLabelText("Puntos por Lección completada");
    fireEvent.change(input, { target: { value: "30" } });
    fireEvent.blur(input);
    await waitFor(() => expect(sent(calls, "PUT", "/api/admin/club/reglas/leccion")).toEqual([{ puntos: 30 }]));
  });
});

describe("editor de cursos", () => {
  it("crea un curso con una lección y una pregunta y lo publica", async () => {
    const srv = editorServer();
    const calls = mockAdmin({ ...BASE, "/api/admin/academia/ajustes": SETTINGS, ...srv.routes });
    renderApp("/admin/academia/cursos");

    /* 1. Nuevo curso: total de módulos programados (1 módulo, 1 lección) sin categorías. */
    fireEvent.click(await screen.findByRole("button", { name: "Nuevo curso" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo curso" });
    expect(within(dialog).queryByLabelText("Categoría")).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("Título en español"), { target: { value: "Curso de prueba" } });
    fireEvent.change(within(dialog).getByLabelText("Título en inglés"), { target: { value: "Test course" } });
    fireEvent.change(within(dialog).getByLabelText("Autor o ponente (solo se muestra)"), { target: { value: "MVZ Ejemplo" } });
    fireEvent.change(within(dialog).getByLabelText("Total de módulos programados"), { target: { value: "1" } });
    fireEvent.change(within(dialog).getByLabelText("Lecciones iniciales por módulo (0 = Próximamente)"), { target: { value: "1" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear curso y abrir el editor" }));
    await waitFor(() => expect(where()).toBe("/admin/academia/editor/abc123/0/0"));
    const created = sent(calls, "POST", "/api/admin/editor/cursos")[0] as { modulos: unknown; precio: number };
    expect(created.modulos).toEqual([{ nombre: "Módulo 1", lecciones: 1 }]);
    expect(created.precio).toBe(0);

    /* 2. Lección: video de Bunny y duración. */
    const video = await screen.findByLabelText("Código de inserción, URL del reproductor o «librería/ID»");
    fireEvent.change(video, { target: { value: "123456/0a1b2c3d-1111-2222-3333-444455556666" } });
    fireEvent.blur(video);
    expect(await screen.findByText("123456")).toBeInTheDocument();
    const dur = screen.getByLabelText("Duración del video (min:seg)");
    fireEvent.change(dur, { target: { value: "12:40" } });
    fireEvent.blur(dur);
    await waitFor(() => expect(srv.get()!.modulos[0]!.lecciones[0]!.dur).toBe("12:40"));

    /* 3. Examen final (opcional): se agrega desde el temario y se añade una pregunta de verdadero o falso. */
    fireEvent.click(screen.getByRole("button", { name: "Agregar examen" }));
    await waitFor(() => expect(where()).toBe("/admin/academia/editor/abc123/examen/0"));
    fireEvent.click(await screen.findByRole("button", { name: "Verdadero o falso" }));
    const q = await screen.findByLabelText("Pregunta 1");
    fireEvent.change(q, { target: { value: "La ciclosporina es un inmunomodulador." } });
    fireEvent.blur(q);
    await waitFor(() => expect(srv.get()!.examen.preguntas[0]!.texto).toBe("La ciclosporina es un inmunomodulador."));
    expect(srv.get()!.examen.preguntas[0]!.correctas).toEqual([0]);

    /* 4. Publicar: sin pendientes, se publica. */
    await waitFor(() => expect(screen.queryByRole("button", { name: "Ver pendientes" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Publicar curso" }));
    await waitFor(() => expect(sent(calls, "POST", "/api/admin/editor/cursos/abc123/publicar")).toHaveLength(1));
    expect(await screen.findByRole("button", { name: "Revisar y guardar" })).toBeInTheDocument();
    expect(toastText()).toBe("Curso publicado. Ya aparece en Academia.");
  });

  it("Editar en un curso del catálogo lo pasa al editor y lo abre", async () => {
    const srv = editorServer("def456");
    srv.routes["/api/admin/editor/cursos"]!("POST", {
      titulo: "Bloque 1 · Oftalmología y otitis",
      tituloEn: "",
      tipo: "Diplomado",
      categoria: "Diplomado Integral",
      instructor: "",
      nivel: "Todos los niveles",
      precioRegular: 4999,
      precio: 2999,
      modulos: [{ nombre: "Módulo 1", lecciones: 2 }],
    });
    const calls = mockAdmin({
      ...BASE,
      "/api/admin/academia/ajustes": SETTINGS,
      ...srv.routes,
      "/api/admin/editor/desde-catalogo/oftalmologia": () => ({ curso: srv.get()!, pendientes: [] }),
    });
    renderApp("/admin/academia/cursos");
    fireEvent.click(await screen.findByRole("button", { name: "Editar · Bloque 1 · Oftalmología y otitis" }));
    await waitFor(() => expect(sent(calls, "POST", "/api/admin/editor/desde-catalogo/oftalmologia")).toHaveLength(1));
    await waitFor(() => expect(where()).toBe("/admin/academia/editor/def456/0/0"));
  });

  it("con pendientes no llama a publicar y muestra la lista", async () => {
    const srv = editorServer();
    mockAdmin({ ...BASE, "/api/admin/academia/ajustes": SETTINGS, ...srv.routes });
    srv.routes["/api/admin/editor/cursos"]!("POST", {
      titulo: "Curso",
      tituloEn: "Course",
      tipo: "Curso",
      categoria: "Odontología",
      instructor: "MVZ",
      nivel: "Básico",
      precioRegular: 0,
      precio: 0,
      modulos: [{ nombre: "M1", lecciones: 1 }],
    });
    srv.get()!.examen.habilitado = true;
    renderApp("/admin/academia/editor/abc123/0/0");
    fireEvent.click(await screen.findByRole("button", { name: "Publicar curso" }));
    const dialog = await screen.findByRole("dialog", { name: "Antes de publicar" });
    expect(within(dialog).getByText("Cierre · Examen final: sin preguntas")).toBeInTheDocument();
    /* Una lección sin video ya no impide publicar: queda pendiente de grabación (ADR-010). */
    expect(within(dialog).queryByText(/falta el video de Bunny/)).toBeNull();
  });
});

describe("tablero con cifras reales", () => {
  it("indicadores con su tendencia, barras por mes con cambio de indicador, pendientes, webinars y cursos", async () => {
    mockAdmin(BASE);
    session.login("admin");
    renderApp("/admin");
    expect(await screen.findByText("Cifras al 11/12/2026 · datos del demo")).toBeInTheDocument();
    const kpi = (nombre: string) => [...document.querySelectorAll<HTMLElement>(".tb-kpi")].find((k) => k.querySelector("small")?.textContent === nombre)!;
    expect(kpi("Médicos registrados")).toHaveTextContent("412 +50 % vs. mes anterior · 18 este mes");
    expect(kpi("Inscripciones a cursos")).toHaveTextContent("186 -25 % vs. mes anterior · 9 este mes");
    expect(kpi("Registros a webinars")).toHaveTextContent("1,342140 este mes");
    expect(kpi("Constancias emitidas")).toHaveTextContent("Sin altas este mes");

    /* Una serie a la vez; la tabla oculta la lee el lector de pantalla. */
    const tabla = () => screen.getByRole("table", { hidden: true });
    expect(within(tabla()).getByRole("row", { name: "Oct 2026 210", hidden: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Constancias" }));
    expect(screen.getByRole("button", { name: "Constancias" })).toHaveAttribute("aria-pressed", "true");
    expect(within(tabla()).getByRole("row", { name: "Oct 2026 40", hidden: true })).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /Inscripciones por aprobar/ })).toHaveAttribute("href", "/admin/academia/inscripciones");
    expect(screen.getByRole("link", { name: /Cédulas por verificar/ })).toHaveAttribute("href", "/admin/medicos");
    expect(screen.queryByText("Médicos con perfil incompleto")).toBeNull();
    expect(screen.getByText("Otitis externa").closest(".tb-web")).toHaveTextContent("20/12/2026 · 20:00 h87registrados");
    expect(screen.getByText("Oftalmología").closest(".tb-curso")).toHaveTextContent("40");
  });

  it("K-41, K-42 y K-43: filtros por fecha en Tablero y Reportes y tabla Por instructor", async () => {
    const calls = mockAdmin({
      ...BASE,
      "/api/admin/academia/reportes": {
        kpis: { tasaFinalizacion: 50, calificacionPromedio: 9.2, activos: 4, inactivos: 1, constancias: 2 },
        inscripcionesPorMes: [{ mes: "11", total: 5 }],
        promedioPorExamen: [],
        porCurso: [{ slug: "oftalmologia", titulo: "Oftalmología", inscritas: 4, terminaron: 2, tasa: 50, promedio: 9.2, constancias: 2 }],
        porInstructor: [{ instructor: "Dr. Carlos Vega", cursos: 2, inscritas: 6, terminaron: 3, tasa: 50, promedio: 9.1, constancias: 3 }],
      },
    });
    session.login("admin");
    renderApp("/admin");
    fireEvent.change(await screen.findByLabelText("Mes"), { target: { value: "2026-11" } });
    await waitFor(() => expect(calls.some((c) => c.url === "/api/admin/tablero?mes=2026-11")).toBe(true));

    renderApp("/admin/academia/reportes");
    expect(await screen.findByText("Dr. Carlos Vega")).toBeInTheDocument();
    fireEvent.change(screen.getAllByLabelText("Desde").at(-1)!, { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getAllByLabelText("Hasta").at(-1)!, { target: { value: "2026-11-30" } });
    await waitFor(() => expect(calls.some((c) => c.url === "/api/admin/academia/reportes?desde=2026-10-01&hasta=2026-11-30")).toBe(true));
  });

  it("K-09 y K-12: modal de importación de listado en Inscripciones y plazo configurable de recordatorios en Automatizaciones", async () => {
    let autos = [
      { id: 7, nombre: "Recordatorio de activación de cuenta", disparador: "Si el usuario asignado no ha ingresado en {dias} días", mensaje: "Hola {nombre}", activa: true, correo: true, panel: false, dias: 5 },
    ];
    const calls = mockAdmin({
      ...BASE,
      "/api/admin/inscripciones": enrollments(),
      "/api/admin/academia/automatizaciones": () => autos,
      "/api/admin/academia/automatizaciones/7": (_m: string, b: unknown) => {
        autos = [{ ...autos[0]!, ...(b as object) }];
        return autos[0];
      },
      "/api/admin/academia/activaciones": [
        { inscripcionId: 21, u: "MVZ Paola Ruiz", nombre: "MVZ Paola Ruiz", correo: "paola.ruiz@correo-ejemplo.mx", s: "odontologia", titulo: "Odontología", asignadoEn: "2026-11-20", bienvenidaEnviadaEn: "2026-11-20", recordatorioEnviadoEn: null, activadoEn: null },
      ],
      "/api/admin/academia/recordatorios/ejecutar": { dias: 1, revisados: 1, enviados: 1, yaNotificados: 0, yaActivos: 0, proveedorCorreo: "registro", detalle: [] },
    });
    session.login("admin");
    renderApp("/admin/academia/inscripciones");
    fireEvent.click(await screen.findByRole("button", { name: /Importar listado/ }));
    expect(await screen.findByRole("dialog", { name: "Importar listado (Excel)" })).toBeInTheDocument();

    renderApp("/admin/academia/automatizaciones");
    const plazo = await screen.findByLabelText("Plazo en días");
    fireEvent.change(plazo, { target: { value: "1" } });
    await waitFor(() => expect(sent(calls, "PATCH", "/api/admin/academia/automatizaciones/7")).toEqual([{ dias: 1 }]));
    expect(await screen.findByText("Seguimiento de activaciones")).toBeInTheDocument();
    expect(screen.getByText("Pendiente de activar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Enviar recordatorios pendientes/ }));
    await confirmar("Enviar recordatorios");
    await waitFor(() => expect(calls.some((c) => c.init?.method === "POST" && c.url === "/api/admin/academia/recordatorios/ejecutar")).toBe(true));
  });
});
