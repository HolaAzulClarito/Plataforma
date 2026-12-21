/* Todos los textos fijos del administrador tienen traducción al inglés (pantallas y modales principales). */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { AdminWebinarList, AutomationList, CertTemplateDetail, GradebookRow, StudentDetail, StudentRow, AttemptRow, AcademyReport, ExamConfigRow, PageList, UsuarioDetalle, UsuariosPagina } from "@kiron/shared";
import { EXAM_DEFAULTS, expandProduct, type AdminProductList } from "@kiron/shared";
import { PRODUCTS } from "../../test/fixtures";
import { clearMissing, getMissing } from "../../i18n";
import { session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { COURSE_LIST, DASHBOARD, editorServer, enrollments, mockAdmin, requests, rewards, RULES, SETTINGS, verifs } from "./testing";

const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));

const VARS = { nombre: { x: 50, y: 41, size: 40, on: true }, curso: { x: 50, y: 58, size: 19, on: true }, fecha: { x: 22, y: 84, size: 13, on: true }, folio: { x: 50, y: 84, size: 13, on: true }, qr: { x: 85, y: 81, size: 84, on: true } };
const TPL: CertTemplateDetail = { id: "c1", nombre: "Plantilla general", estado: "published", orientacion: "horizontal", cursos: ["oftalmologia"], vars: VARS, imagen: null };

const srv = editorServer();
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
srv.routes["/api/admin/editor/cursos/abc123/examen/preguntas"]!("POST", { tipo: "om" });

const API = {
  "/api/admin/tablero": DASHBOARD,
  "/api/admin/usuarios": {
    filas: [{ cuentaId: "00000000-0000-4000-8000-000000000001", correo: "ana@ficticio.test", nombre: "Ana Ficticia", cedula: "1234567", nivel: "medico_veterinario", siglas: "MVZ", rol: "mvz", perfilCompleto: false, origen: "wordpress", registro: "15/03/2019", ultimoAcceso: null, wpPendiente: true }],
    total: 1,
    pagina: 1,
    porPagina: 50,
    resumen: { total: 1, activos: 0, wpPendiente: 1, perfilIncompleto: 1, admins: 0, wordpress: 1 },
    demo: false,
  } satisfies UsuariosPagina,
  "/api/admin/usuarios/00000000-0000-4000-8000-000000000001": {
    ...{ cuentaId: "00000000-0000-4000-8000-000000000001", correo: "ana@ficticio.test", nombre: "Ana Ficticia", cedula: "1234567", nivel: "medico_veterinario", siglas: "MVZ", rol: "mvz", perfilCompleto: false, origen: "wordpress", registro: "15/03/2019", ultimoAcceso: null, wpPendiente: true },
    ocupacionOriginal: "PMVZ",
    ciudad: "Ciudad Ficticia",
    estado: null,
    pais: "México",
    certificados: 2,
    webinars: 5,
  } satisfies UsuarioDetalle,
  "/api/admin/cursos": COURSE_LIST,
  "/api/admin/medicos/verificaciones": verifs(),
  "/api/admin/webinars": {
    nuevos: [],
    historial: [
      { slug: "proximo", titulo: "Webinar", fecha: "15/12/2026", estado: "Próximo", registrados: 418, asistentes: null },
      { slug: "ejemplo-2026-11-12", titulo: "Webinar anterior · ejemplo 1", fecha: "12/11/2026", estado: "Concluido", registrados: 512, asistentes: 342 },
    ],
    cloudflare: true,
    landingBase: "http://localhost:5173/webinar/",
  } satisfies AdminWebinarList,
  "/api/club/reglas": RULES,
  "/api/club/premios": rewards(),
  "/api/admin/banners": [
    { id: "b1", titulo: "Banner de prueba", enlace: "/productos", imagenRef: "curso:oftalmologia", imagen: "/img/b1.webp", imagenMovilRef: null, imagenMovil: null, encuadre: { ajuste: "rellenar", x: 50, y: 50, zoom: 100, fondo: "#ffffff" }, encuadreMovil: { ajuste: "rellenar", x: 50, y: 50, zoom: 100, fondo: "#ffffff" }, orden: 0, publicado: true },
    { id: "b2", titulo: "Banner oculto", enlace: null, imagenRef: "webinar:x", imagen: null, imagenMovilRef: null, imagenMovil: null, encuadre: { ajuste: "completa", x: 50, y: 50, zoom: 100, fondo: "#ffffff" }, encuadreMovil: { ajuste: "rellenar", x: 50, y: 50, zoom: 100, fondo: "#ffffff" }, orden: 1, publicado: false },
  ],
  "/api/admin/paginas": [{ id: 1, titulo: "Inicio", url: "/", estado: "Publicada", edicion: "30/10/2026", bloques: ["Héroe"], seo: { titulo: "Inicio · Kirón", descripcion: "Laboratorio veterinario mexicano", idioma: "es" } }] satisfies PageList,
  "/api/admin/inscripciones": enrollments(),
  "/api/admin/academia/alumnos": [{ nombre: "MVZ Paola Ruiz", correo: "paola.ruiz@correo-ejemplo.mx", registro: "02/02/2025", cursos: 2 }] satisfies StudentRow[],
  "/api/admin/academia/calificaciones": [
    { u: "MVZ Paola Ruiz", nombre: "MVZ Paola Ruiz", correo: "p@x.mx", s: "oftalmologia", titulo: "Bloque 1", avance: 100, nota: 9.5, intentosUsados: 1, intentosMax: 2, ultimoAcceso: "10/11/2026", estado: "Aprobado" },
    { u: "MVZ Jorge", nombre: "MVZ Jorge", correo: "j@x.mx", s: "oftalmologia", titulo: "Bloque 1", avance: 10, nota: null, intentosUsados: 0, intentosMax: null, ultimoAcceso: "10/10/2026", estado: "Inactivo" },
  ] satisfies GradebookRow[],
  "/api/admin/academia/alumnos/detalle": {
    nombre: "MVZ Paola Ruiz",
    correo: "paola.ruiz@correo-ejemplo.mx",
    registro: "02/02/2025",
    cursos: [
      { inscripcionId: 1, s: "oftalmologia", titulo: "Bloque 1", inscripcion: "approved", accesoActivo: true, venceEl: "2026-12-31", motivoInactivo: null, inscrito: "03/02/2025", avance: 100, nota: 9.5, estado: "Aprobado", intentosMax: 2, ultimoAcceso: "10/11/2026", folio: "KI-2026-000123", intentos: [{ id: 1, n: 1, f: "10/11/2026", nota: 9.5, ok: true, enCurso: false }] },
      { inscripcionId: 2, s: "odontologia", titulo: "Odontología", inscripcion: "pending", accesoActivo: false, venceEl: null, motivoInactivo: "pendiente", inscrito: "25/11/2026", avance: null, nota: null, estado: null, intentosMax: null, ultimoAcceso: null, folio: null, intentos: [] },
    ],
  } satisfies StudentDetail,
  "/api/admin/academia/intentos": [{ id: 1, u: "MVZ Paola Ruiz", nombre: "MVZ Paola Ruiz", s: "oftalmologia", titulo: "Bloque 1", n: 1, f: "10/11/2026", nota: 9.5, ok: true, t: 1610, conDetalle: false }] satisfies AttemptRow[],
  "/api/admin/academia/examenes": [{ slug: "oftalmologia", titulo: "Bloque 1", config: EXAM_DEFAULTS }] satisfies ExamConfigRow[],
  "/api/admin/academia/solicitudes": requests(),
  "/api/admin/academia/ajustes": SETTINGS,
  "/api/admin/academia/banco": [{ id: 1, texto: "¿Pregunta?", tipo: "om", tema: "Oftalmología", usos: 2 }],
  "/api/admin/academia/plantillas": [{ ...TPL, tieneImagen: false }],
  "/api/admin/academia/plantillas/c1": TPL,
  "/api/admin/academia/automatizaciones": [
    { id: 1, nombre: "Recordatorio de avance", disparador: "Si el alumno lleva 7 días sin entrar a un curso", mensaje: "Hola {nombre}, vas en {avance} de {curso}. Retoma donde te quedaste: {enlace}", activa: true, correo: true, panel: false },
    { id: 7, nombre: "Recordatorio de activación de cuenta", disparador: "Si el usuario asignado no ha ingresado en {dias} días", mensaje: "Hola {nombre}, tienes pendiente activar tu cuenta para entrar a {curso}. Ingresa aquí: {enlace}", activa: true, correo: true, panel: false, dias: 5 },
  ] satisfies AutomationList,
  "/api/admin/academia/activaciones": [
    { inscripcionId: 11, u: "MVZ Paola Ruiz", nombre: "MVZ Paola Ruiz", correo: "paola.ruiz@correo-ejemplo.mx", s: "oftalmologia", titulo: "Bloque 1", asignadoEn: "2026-11-20", bienvenidaEnviadaEn: "2026-11-20", recordatorioEnviadoEn: null, activadoEn: null },
  ],
  "/api/admin/academia/reportes": {
    kpis: { tasaFinalizacion: 40, calificacionPromedio: 9.1, activos: 6, inactivos: 2, constancias: 3 },
    inscripcionesPorMes: [{ mes: "10", total: 3 }],
    promedioPorExamen: [{ slug: "oftalmologia", titulo: "Bloque 1", intentos: 2, promedio: 9 }],
    porCurso: [{ slug: "oftalmologia", titulo: "Bloque 1", inscritas: 3, terminaron: 1, tasa: 33, promedio: 9.5, constancias: 1 }],
    porInstructor: [{ instructor: "Sin instructor asignado", cursos: 1, inscritas: 3, terminaron: 1, tasa: 33, promedio: 9.5, constancias: 1 }],
  } satisfies AcademyReport,
  "/api/admin/productos": { items: [expandProduct({ ...PRODUCTS[0]!, sku: "KI-OF-01" })], total: 1, counts: { all: 1, published: 1, draft: 0 } } satisfies AdminProductList,
  "/api/admin/productos/kiroftal": expandProduct({ ...PRODUCTS[0]!, images: ["/img/p2.png"] }),
  ...srv.routes,
};

const ROUTES = [
  "/admin",
  "/admin/medicos",
  "/admin/webinars",
  "/admin/webinars/nuevo",
  "/admin/club",
  "/admin/paginas",
  "/admin/banners",
  "/admin/productos",
  "/admin/productos/nuevo",
  "/admin/productos/editar/kiroftal",
  "/admin/academia/cursos",
  "/admin/academia/inscripciones",
  "/admin/academia/alumnos",
  "/admin/academia/calificaciones",
  "/admin/academia/intentos",
  "/admin/academia/examenes",
  "/admin/academia/constancias",
  "/admin/academia/automatizaciones",
  "/admin/academia/reportes",
  "/admin/academia/ajustes",
  "/admin/academia/editor/abc123/0/0",
  "/admin/academia/editor/abc123/examen/0",
  "/admin/academia/editor/abc123/datos/0",
];

describe("textos del administrador en inglés", () => {
  it.each(ROUTES)("%s no deja textos sin traducir", async (path) => {
    mockAdmin(API);
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp(path);
    await screen.findByRole("heading", { level: 1 });
    await settle();
    await settle();
    expect(getMissing()).toEqual([]);
  });

  it("modales principales sin textos sin traducir", async () => {
    mockAdmin(API);
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp("/admin/academia/cursos");
    fireEvent.click(await screen.findByRole("button", { name: "New course" }));
    await settle();
    /* El alta de webinars ya no es modal: es la página /admin/webinars/nuevo (en ROUTES). */
    expect(getMissing()).toEqual([]);
  });

  it("detalle del usuario sin textos sin traducir", async () => {
    mockAdmin(API);
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp("/admin/medicos");
    fireEvent.click(await screen.findByRole("button", { name: "Edit · Ana Ficticia" }));
    await screen.findByText("Edit details");
    expect(screen.getByRole("button", { name: /Make administrator/ })).toBeTruthy();
    expect((screen.getByLabelText("Email", { selector: "#usM" }) as HTMLInputElement).value).toBe("ana@ficticio.test");
    expect(screen.getByLabelText("New password (optional)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /reset email/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Make administrator/ }));
    await screen.findByText(/will have access to the admin panel/);
    await settle();
    expect(getMissing()).toEqual([]);
  });

  it("administradores y alta de administrador sin textos sin traducir", async () => {
    mockAdmin(API);
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp("/admin/medicos");
    fireEvent.click(await screen.findByRole("tab", { name: /Administrators/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Add administrator/ }));
    await screen.findByText(/Registered like any user/);
    expect(screen.getByLabelText("Password")).toBeTruthy();
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Delete · / }).length).toBeGreaterThan(0);
    await settle();
    expect(getMissing()).toEqual([]);
  });

  it("detalle del alumno sin textos sin traducir", async () => {
    mockAdmin(API);
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp("/admin/academia/alumnos");
    fireEvent.click(await screen.findByRole("button", { name: "View student · MVZ Paola Ruiz" }));
    await screen.findByText("General information");
    await settle();
    expect(getMissing()).toEqual([]);
  });
});

describe("Representantes del administrador", () => {
  it("edita zonas y personas, guarda la página completa y no deja textos sin traducir", async () => {
    let guardado: unknown;
    const calls = mockAdmin({
      ...API,
      "/api/admin/representantes": (m: string, body: unknown) => {
        if (m === "PUT") guardado = body;
        return body;
      },
    });
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp("/admin/representantes");
    const zona = await screen.findByLabelText("Zone");
    expect((zona as HTMLInputElement).value).toBe("Centro");
    const guardar = screen.getByRole("button", { name: "Save changes" });
    expect((guardar as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Position (optional) · Persona Ejemplo"), { target: { value: "Supervisor" } });
    fireEvent.click(screen.getByRole("button", { name: /Add zone/ }));
    expect(screen.getAllByLabelText("Zone")).toHaveLength(2);
    fireEvent.change(screen.getAllByLabelText("Zone")[1]!, { target: { value: "Norte" } });
    fireEvent.change(screen.getAllByLabelText("States covered")[1]!, { target: { value: "Sonora" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await settle();
    expect(calls.some((c) => c.init?.method === "PUT")).toBe(true);
    expect(guardado).toEqual({
      zonas: [
        { zone: "Centro", states: "Nuevo León, Baja California, Baja California Sur y Chihuahua", people: [["Persona Ejemplo", "Supervisor", "pejemplo", "55 0000 0000"]] },
        { zone: "Norte", states: "Sonora", people: [] },
      ],
      nacionales: [["Contacto Ejemplo", "Asesor Técnico", "cejemplo", "55 1111 1111"]],
    });
    expect(getMissing()).toEqual([]);
  });
});


describe("Agregar usuario", () => {
  it("manda nombre, correo, contraseña, cédula y siglas; sin textos pendientes de traducir", async () => {
    const calls = mockAdmin({ ...API, "/api/admin/usuarios": (m: string) => (m === "POST" ? { resultado: "creado" } : API["/api/admin/usuarios"]) });
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp("/admin/medicos");
    fireEvent.click(await screen.findByRole("button", { name: "Add user" }));
    const d = within(screen.getByRole("dialog"));
    expect(d.getByRole("button", { name: "Add user" })).toBeDisabled();
    for (const [l, value] of [["Full name", "Persona Nueva"], ["Email", "nueva@ficticio.test"], ["Password", "Clave-Ficticia-1"], ["Level (initials, optional)", "MVZ"]] as const)
      fireEvent.change(d.getByLabelText(l), { target: { value } });
    fireEvent.click(d.getByRole("button", { name: "Add user" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const post = calls.filter((c) => c.init?.method === "POST").map((c) => JSON.parse(String(c.init?.body)));
    expect(post).toEqual([{ nombre: "Persona Nueva", correo: "nueva@ficticio.test", password: "Clave-Ficticia-1", cedula: null, siglas: "MVZ" }]);
    expect(getMissing()).toEqual([]);
  });
});

describe("Usuarios por páginas", () => {
  it("pide una página a la vez; la búsqueda regresa a la página 1", async () => {
    const pagina = API["/api/admin/usuarios"];
    const calls = mockAdmin({ ...API, "/api/admin/usuarios": { ...pagina, total: 120, resumen: { ...pagina.resumen, total: 121, admins: 1 } } });
    session.login("admin");
    session.setLang("en");
    clearMissing();
    renderApp("/admin/medicos");
    await screen.findByText("Page 1 of 3");
    const usuarios = () => calls.filter((c) => c.url.includes("/api/admin/usuarios")).map((c) => c.url);
    await settle();
    expect(usuarios()).toHaveLength(1);
    expect(screen.getByRole("tab", { name: /Users/ }).textContent).toContain("120");
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    await settle();
    expect(usuarios().at(-1)).toMatch(/pagina=2/);
    expect(screen.getByText("Page 2 of 3")).toBeTruthy();
    /* Nivel muestra las siglas que escribió la persona, nunca "estudiante"; ya no hay filtro por nivel. */
    expect(screen.getByRole("cell", { name: "MVZ" })).toBeTruthy();
    expect(screen.queryByLabelText("Level")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Name, email, license or initials"), { target: { value: "mvz" } });
    await waitFor(() => expect(usuarios().at(-1)).toMatch(/buscar=mvz/));
    expect(usuarios().at(-1)).not.toMatch(/pagina=/);
    expect(getMissing()).toEqual([]);
  });
});
