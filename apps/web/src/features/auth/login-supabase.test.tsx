/* Inicio de sesión real (VITE_AUTH_MODE=supabase) y modo demo (por defecto), contra el contrato de packages/shared/src/auth.ts.
   El fetch simulado responde con el código HTTP que daría la API para cada caso. */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_MENSAJES, DEMO_ROLE_HEADER, type MyCoursesResponse, type MyWebinarStatus, type SesionInfo, type WebinarSummary } from "@kiron/shared";
import { downloadApiCsv } from "../admin/common";
import { ASISTENCIA_SIN_MEDICION } from "../webinars/status";
import { AVISO_API_DEMO, AVISO_WEB_DEMO } from "./ModoAuthAviso";
import { openLogin } from "./LoginModal";
import { SESION_REAL_NO_DISPONIBLE } from "./sesionReal";
import { clearMissing, getMissing } from "../../i18n";
import { apiGet } from "../../lib/api";
import { ADMIN_SIN_2FA } from "../../lib/authMode";
import { getCuenta } from "../../state/cuenta";
import { getSession, session } from "../../state/session";
import { CATALOG } from "../../test/fixtures";
import { renderApp } from "../../test/utils";

type Respuesta = { status: number; body?: unknown };
type Manejador = (body: unknown) => Respuesta;
interface Llamada {
  method: string;
  path: string;
  body: unknown;
  credentials: RequestCredentials | undefined;
  headers: Record<string, string>;
}

/* Rutas como "POST /api/auth/sesion" o solo "/api/x" (GET). Sin ruta: el catálogo público con 200, si no 404. */
function api(rutas: Record<string, Manejador | Respuesta>): Llamada[] {
  const llamadas: Llamada[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const path = String(input).split("?")[0]!;
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
      llamadas.push({ method, path, body, credentials: init?.credentials, headers: (init?.headers ?? {}) as Record<string, string> });
      const def = rutas[`${method} ${path}`] ?? (method === "GET" ? rutas[path] : undefined);
      const r: Respuesta = typeof def === "function" ? def(body) : (def ?? (method === "GET" && Object.hasOwn(CATALOG, path) ? { status: 200, body: CATALOG[path] } : { status: 404, body: { error: "No encontrado" } }));
      return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
    }),
  );
  return llamadas;
}

const ok = (body: unknown): Respuesta => ({ status: 200, body });
const SIN_SESION: Respuesta = { status: 401, body: { error: AUTH_MENSAJES.sinSesion } };
const COMPLETO: SesionInfo = { rol: "mvz", perfilCompleto: true, nombre: "María López Ruiz" };
const INCOMPLETO: SesionInfo = { rol: "mvz", perfilCompleto: false, nombre: null };
const SIN_CURSOS: MyCoursesResponse = { cursos: [], solicitudes: [] };
/* Lo que pide el inicio del panel. */
const PANEL = {
  "/api/me/cursos": ok(SIN_CURSOS),
  "/api/me/constancias": ok([]),
  "/api/me/puntos": ok({ saldo: 0, canjeados: [], movimientos: [] }),
  "/api/club/premios": ok([]),
};

const de = (ll: Llamada[], method: string, path: string) => ll.filter((l) => l.method === method && l.path === path);
const dialogo = () => screen.findByRole("dialog", { name: "Tu cuenta de médico" });

async function entrar(email: string, password: string) {
  const d = await dialogo();
  fireEvent.change(within(d).getByLabelText("Correo"), { target: { value: email } });
  fireEvent.change(within(d).getByLabelText("Contraseña"), { target: { value: password } });
  fireEvent.click(within(d).getByRole("button", { name: "Iniciar sesión" }));
  return d;
}

describe("VITE_AUTH_MODE=supabase", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_AUTH_MODE", "supabase");
    session.reset();
  });

  it("al cargar consulta /api/auth/yo con cookies y sin X-Demo-Role; sin sesión, /panel abre el login real sin datos escritos", async () => {
    const ll = api({ "/api/auth/yo": SIN_SESION });
    renderApp("/panel");
    const d = await dialogo();
    const yo = de(ll, "GET", "/api/auth/yo");
    expect(yo).toHaveLength(1);
    expect(yo[0]!.credentials).toBe("include");
    expect(yo[0]!.headers[DEMO_ROLE_HEADER]).toBeUndefined();
    expect(within(d).getByLabelText("Correo")).toHaveValue("");
    expect(within(d).getByLabelText("Contraseña")).toHaveValue("");
    /* Pestaña Crear cuenta real (registro), abierta en Entrar. */
    expect(within(d).getByRole("tab", { name: "Entrar" })).toHaveAttribute("aria-selected", "true");
    expect(within(d).getByRole("tab", { name: "Crear cuenta" })).toHaveAttribute("aria-selected", "false");
    expect(getSession().role).toBeNull();
    /* Nunca se inicia la sesión simulada. */
    expect(screen.getByText(AUTH_MENSAJES.sinSesion)).toBeInTheDocument();
  });

  it("con cookie vigente entra directo al panel con el nombre real y sin pedir /api/sesion", async () => {
    const ll = api({ "/api/auth/yo": ok(COMPLETO), ...PANEL });
    renderApp("/panel");
    /* Aparece en el menú de usuario y en el panel. */
    expect((await screen.findAllByText("María López Ruiz")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("ML").length).toBeGreaterThan(0);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(de(ll, "GET", "/api/me/cursos").length).toBeGreaterThan(0));
    expect(de(ll, "GET", "/api/sesion")).toEqual([]);
    const cursos = de(ll, "GET", "/api/me/cursos");
    expect(cursos[0]!.credentials).toBe("include");
    expect(cursos[0]!.headers[DEMO_ROLE_HEADER]).toBeUndefined();
  });

  it("login correcto con perfil incompleto: POST /api/auth/sesion y redirige a /panel/perfil", async () => {
    const ll = api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/sesion": () => ok(INCOMPLETO), ...PANEL });
    renderApp("/panel/cursos");
    await entrar("  MVZ1@Ficticio.TEST ", "Clave Ficticia 1");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/panel/perfil"));
    const [login] = de(ll, "POST", "/api/auth/sesion");
    /* El correo se normaliza como en la API; la contraseña nunca se recorta. */
    expect(login!.body).toEqual({ email: "mvz1@ficticio.test", password: "Clave Ficticia 1" });
    expect(login!.credentials).toBe("include");
    expect(getSession().role).toBe("mvz");
    expect(getCuenta()).toMatchObject({ verificada: true, perfilCompleto: false, nombre: null });
    expect(await screen.findByRole("heading", { name: "Mi perfil" })).toBeInTheDocument();
  });

  it("login correcto con perfil completo: va al destino pedido", async () => {
    api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/sesion": () => ok(COMPLETO), ...PANEL });
    renderApp("/panel/constancias");
    await entrar("mvz1@ficticio.test", "x");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("location")).toHaveTextContent("/panel/constancias");
    expect(await screen.findByRole("heading", { name: "Mis certificados" })).toBeInTheDocument();
  });

  it.each([
    [401, AUTH_MENSAJES.credencialesInvalidas],
    [429, AUTH_MENSAJES.demasiadosIntentos],
    [503, "Servicio no disponible. Intenta de nuevo en unos minutos."],
  ])("login con %i: muestra el mensaje de la API en una alerta y no inicia sesión", async (status, mensaje) => {
    api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/sesion": () => ({ status, body: { error: mensaje } }) });
    renderApp("/panel");
    const d = await entrar("mvz1@ficticio.test", "incorrecta");
    expect(await within(d).findByRole("alert")).toHaveTextContent(mensaje);
    expect(within(d).getByLabelText("Correo")).toHaveAttribute("aria-invalid", "true");
    expect(getSession().role).toBeNull();
  });

  it("valida en la web antes de llamar a la API (correo inválido o sin contraseña)", async () => {
    const ll = api({ "/api/auth/yo": SIN_SESION });
    renderApp("/panel");
    const d = await entrar("no-es-correo", "x");
    expect(within(d).getByRole("alert")).toHaveTextContent("Escribe un correo válido y tu contraseña.");
    expect(de(ll, "POST", "/api/auth/sesion")).toEqual([]);
  });

  it("recuperar contraseña: POST /api/auth/recuperar y muestra siempre el mismo aviso", async () => {
    const ll = api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/recuperar": () => ({ status: 202, body: { mensaje: AUTH_MENSAJES.recuperacionEnviada } }) });
    renderApp("/panel");
    const d = await dialogo();
    fireEvent.click(within(d).getByRole("button", { name: "¿Olvidaste tu contraseña?" }));
    fireEvent.change(within(d).getByLabelText("Correo"), { target: { value: "Alguien@Ficticio.test" } });
    fireEvent.click(within(d).getByRole("button", { name: "Enviar instrucciones" }));
    expect(await within(d).findByRole("status")).toHaveTextContent(AUTH_MENSAJES.recuperacionEnviada);
    expect(de(ll, "POST", "/api/auth/recuperar").map((l) => l.body)).toEqual([{ email: "alguien@ficticio.test" }]);
  });

  it("completar perfil: precarga con GET /api/me/perfil y manda nombre, teléfono, cédula y siglas en el PATCH; vuelve al panel", async () => {
    const ll = api({
      "/api/auth/yo": ok(INCOMPLETO),
      "/api/me/perfil": () => ok({ nombre: null, cedula: null, nivel: "sin_dato", siglas: null, telefono: "5500000001" }),
      "PATCH /api/me/perfil": () => ok({ rol: "mvz", perfilCompleto: true, nombre: "María López Ruiz", puntosRegistro: 100 }),
      ...PANEL,
    });
    renderApp("/panel/perfil");
    const form = await screen.findByRole("form", { name: "Mi perfil" });
    expect(within(form).getByLabelText("Teléfono")).toHaveValue("5500000001");
    expect(within(form).queryByRole("button", { name: /foto/i })).toBeNull();
    fireEvent.change(within(form).getByLabelText("Nombre completo"), { target: { value: "María López Ruiz" } });
    fireEvent.change(within(form).getByLabelText("Teléfono"), { target: { value: "55 0000 0002" } });
    fireEvent.change(within(form).getByLabelText("Cédula profesional"), { target: { value: "1234-567" } });
    fireEvent.change(within(form).getByLabelText("Profesión (siglas)"), { target: { value: "MVZ" } });
    fireEvent.click(within(form).getByRole("button", { name: "Guardar perfil" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/panel$/));
    expect(de(ll, "PATCH", "/api/me/perfil").map((l) => l.body)).toEqual([
      { nombre: "María López Ruiz", cedula: "1234-567", siglas: "MVZ", telefono: "55 0000 0002" },
    ]);
    expect(getCuenta()).toMatchObject({ perfilCompleto: true, nombre: "María López Ruiz" });
    expect(await screen.findByText("Registro completo: sumaste 100 puntos en el Club MVZ.")).toBeInTheDocument();
  });

  it("completar perfil: sin nombre no llama a la API; cédula inválida y 400 de la API se muestran en la alerta", async () => {
    const ll = api({ "/api/auth/yo": ok(INCOMPLETO), "PATCH /api/me/perfil": () => ({ status: 400, body: { error: "Datos inválidos", campos: ["nombre"] } }), ...PANEL });
    renderApp("/panel/perfil");
    const form = await screen.findByRole("form", { name: "Mi perfil" });
    const alerta = within(form).getByRole("alert");
    fireEvent.click(within(form).getByRole("button", { name: "Guardar perfil" }));
    expect(alerta).toHaveTextContent("Escribe tu nombre completo.");
    fireEvent.change(within(form).getByLabelText("Nombre completo"), { target: { value: "María" } });
    expect(within(form).queryByText(/estudiante/i)).toBeNull();
    fireEvent.change(within(form).getByLabelText("Cédula profesional"), { target: { value: "123456789" } });
    fireEvent.click(within(form).getByRole("button", { name: "Guardar perfil" }));
    expect(alerta).toHaveTextContent(AUTH_MENSAJES.cedulaInvalida);
    fireEvent.change(within(form).getByLabelText("Cédula profesional"), { target: { value: "" } });
    fireEvent.change(within(form).getByLabelText("Teléfono"), { target: { value: "12345" } });
    fireEvent.click(within(form).getByRole("button", { name: "Guardar perfil" }));
    expect(alerta).toHaveTextContent(AUTH_MENSAJES.telefonoInvalido);
    expect(de(ll, "PATCH", "/api/me/perfil")).toEqual([]);
    fireEvent.change(within(form).getByLabelText("Teléfono"), { target: { value: "" } });
    fireEvent.click(within(form).getByRole("button", { name: "Guardar perfil" }));
    await waitFor(() => expect(de(ll, "PATCH", "/api/me/perfil")).toHaveLength(1));
    expect(de(ll, "PATCH", "/api/me/perfil")[0]!.body).toEqual({ nombre: "María", cedula: null, siglas: null, telefono: null });
    await waitFor(() => expect(alerta).toHaveTextContent("Escribe tu nombre completo."));
  });

  it("un 401 en /api/me (sesión vencida) borra la sesión local y pide entrar de nuevo; un 401 de /api/auth/* no", async () => {
    let vencida = false;
    api({
      "/api/auth/yo": ok(COMPLETO),
      ...PANEL,
      "/api/me/cursos": () => (vencida ? SIN_SESION : ok(SIN_CURSOS)),
    });
    renderApp("/panel");
    await screen.findAllByText("María López Ruiz");
    vencida = true;
    await act(async () => {
      await apiGet("/api/me/cursos").catch(() => undefined);
    });
    expect(getSession().role).toBeNull();
    expect(await dialogo()).toBeInTheDocument();
  });

  it("salir: POST /api/auth/salir, borra la sesión local y vuelve al inicio", async () => {
    const ll = api({ "/api/auth/yo": ok(COMPLETO), "POST /api/auth/salir": () => ({ status: 204 }), ...PANEL });
    renderApp("/panel");
    /* El panel carga en diferido: el botón Salir del menú lateral llega después del encabezado. */
    fireEvent.click(await screen.findByRole("button", { name: "Salir" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Cerrar sesión" })).getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(getSession().role).toBeNull());
    /* signOut corre después de esperar a la API (fuera del act del clic): la navegación se pinta un ciclo después. */
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/"));
    expect(de(ll, "POST", "/api/auth/salir")).toHaveLength(1);
    expect(getCuenta()).toMatchObject({ nombre: null, perfilCompleto: false });
    /* Al salir no se abre el login. */
    expect(screen.queryByRole("dialog", { name: "Tu cuenta de médico" })).toBeNull();
  });

  it("/admin sin sesión: aviso de doble factor pendiente en la página, sin formulario ni login simulado", async () => {
    const ll = api({ "/api/auth/yo": SIN_SESION });
    renderApp("/admin");
    expect(await screen.findByText(ADMIN_SIN_2FA)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Contraseña")).toBeNull();
    expect(getSession().role).toBeNull();
    /* Nada del administrador se pide a la API ni se muestra el administrador de ejemplo. */
    expect(ll.filter((l) => l.path.startsWith("/api/admin"))).toEqual([]);
    expect(screen.queryByText(/Doble factor activo/)).toBeNull();
  });

  it("solo pruebas (VITE_ADMIN_SIN_2FA=si): /admin pide correo y contraseña con aviso, entra y queda en /admin", async () => {
    vi.stubEnv("VITE_ADMIN_SIN_2FA", "si");
    const ADMIN_INFO: SesionInfo = { rol: "admin", perfilCompleto: false, nombre: "Admin Pruebas" };
    const ll = api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/sesion": () => ok(ADMIN_INFO) });
    renderApp("/admin");
    const d = await screen.findByRole("dialog", { name: "Administrador · acceso del equipo" });
    expect(d).toHaveTextContent("Acceso de pruebas sin doble factor");
    fireEvent.change(within(d).getByLabelText("Correo"), { target: { value: "admin.prueba@kiron.test" } });
    fireEvent.change(within(d).getByLabelText("Contraseña"), { target: { value: "Clave-Ficticia-123" } });
    fireEvent.click(within(d).getByRole("button", { name: "Iniciar sesión" }));
    await waitFor(() => expect(getSession().role).toBe("admin"));
    expect(de(ll, "POST", "/api/auth/sesion").map((l) => l.body)).toEqual([{ email: "admin.prueba@kiron.test", password: "Clave-Ficticia-123" }]);
    /* El perfil incompleto no manda al admin a /panel/perfil (eso es del médico). */
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/admin"));
    expect(screen.queryByText(ADMIN_SIN_2FA)).toBeNull();
  });

  it("el login de médico ya no ofrece entrar al administrador (decisión del 11/12/2026)", async () => {
    api({ "/api/auth/yo": SIN_SESION });
    renderApp("/panel");
    const d = await dialogo();
    expect(within(d).queryByRole("button", { name: /Soy del equipo Kirón/ })).toBeNull();
    expect(within(d).getByRole("button", { name: "Iniciar sesión" })).toBeInTheDocument();
  });

  it("si /api/auth/yo falla (503) no se disfraza de 'sin sesión': muestra el motivo y Reintentar vuelve a consultar", async () => {
    let n = 0;
    const ll = api({ "/api/auth/yo": () => (++n === 1 ? { status: 503, body: { error: "Servicio no disponible. Intenta de nuevo en unos minutos." } } : ok(COMPLETO)), ...PANEL });
    renderApp("/panel");
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("No pudimos verificar tu sesión.");
    expect(alerta).toHaveTextContent("Servicio no disponible");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(getCuenta().error).toBeTruthy();
    fireEvent.click(within(alerta).getByRole("button", { name: "Reintentar" }));
    expect(await screen.findAllByText("María López Ruiz")).not.toHaveLength(0);
    expect(de(ll, "GET", "/api/auth/yo")).toHaveLength(2);
    expect(getCuenta().error).toBeNull();
  });

  it("si /api/auth/yo no existe (API en demo): lo dice en lugar de abrir un login que no puede funcionar", async () => {
    api({ "/api/auth/yo": { status: 404, body: { error: "No encontrado" } } });
    renderApp("/panel");
    expect(await screen.findByRole("alert")).toHaveTextContent(SESION_REAL_NO_DISPONIBLE);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("aviso de configuración: web en supabase con API en demo (GET /api/health)", async () => {
    api({ "/api/health": ok({ ok: true, version: "2.5.0", auth: "demo" }), "/api/auth/yo": SIN_SESION });
    renderApp("/");
    expect(await screen.findByText(AVISO_API_DEMO)).toBeInTheDocument();
  });

  it("sin aviso de configuración cuando la API también usa la sesión real", async () => {
    const ll = api({ "/api/health": ok({ ok: true, version: "2.5.0", auth: "supabase" }), "/api/auth/yo": SIN_SESION });
    renderApp("/");
    await waitFor(() => expect(de(ll, "GET", "/api/health")).toHaveLength(1));
    await act(async () => {});
    expect(screen.queryByText(AVISO_API_DEMO)).toBeNull();
    expect(screen.queryByText(AVISO_WEB_DEMO)).toBeNull();
  });

  it("CSV del administrador: con cookie y sin X-Demo-Role", async () => {
    const ll = api({ "/api/admin/tablero/csv": { status: 401, body: { error: AUTH_MENSAJES.sinSesion } } });
    act(() => session.setRole("admin"));
    expect(await downloadApiCsv("/admin/tablero/csv", "x.csv")).toBe(false);
    const [l] = de(ll, "GET", "/api/admin/tablero/csv");
    expect(l!.credentials).toBe("include");
    expect(l!.headers[DEMO_ROLE_HEADER]).toBeUndefined();
  });

  it("/admin con sesión de médico: aviso de permiso, sin abrir el login", async () => {
    api({ "/api/auth/yo": ok(COMPLETO) });
    renderApp("/admin");
    expect(await screen.findByText(AUTH_MENSAJES.sinPermiso)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("confirmar nombre en primer acceso (K-11): abre el modal, permite corregirlo una vez y lo bloquea al terminar", async () => {
    const POR_CONFIRMAR: SesionInfo = { rol: "mvz", perfilCompleto: true, nombre: "Juan Excel", confirmarNombre: true };
    const CONFIRMADO: SesionInfo = { rol: "mvz", perfilCompleto: true, nombre: "Juan Pérez García" };
    const ll = api({
      "/api/auth/yo": ok(POR_CONFIRMAR),
      "POST /api/me/perfil/confirmar-nombre": () => ok(CONFIRMADO),
      ...PANEL,
    });
    renderApp("/panel");
    const d = await screen.findByRole("dialog", { name: "Confirma tu nombre" });
    expect(d).toHaveTextContent(/constancias y certificados/);
    const input = within(d).getByLabelText("Nombre completo");
    expect(input).toHaveValue("Juan Excel");
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(within(d).getByRole("button", { name: "Confirmar mi nombre" }));
    expect(within(d).getByRole("alert")).toHaveTextContent("Escribe tu nombre completo.");
    expect(de(ll, "POST", "/api/me/perfil/confirmar-nombre")).toEqual([]);
    fireEvent.change(input, { target: { value: "Juan Pérez García" } });
    fireEvent.click(within(d).getByRole("button", { name: "Confirmar mi nombre" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Confirma tu nombre" })).toBeNull());
    expect(de(ll, "POST", "/api/me/perfil/confirmar-nombre").map((l) => l.body)).toEqual([{ nombre: "Juan Pérez García" }]);
    expect(getCuenta()).toMatchObject({ nombre: "Juan Pérez García", confirmarNombre: false });
  });

  it("Mi perfil con confirmarNombre pendiente (K-11): permite editar el nombre una vez antes de bloquearlo", async () => {
    const POR_CONFIRMAR: SesionInfo = { rol: "mvz", perfilCompleto: true, nombre: "Juan Excel", confirmarNombre: true };
    const ll = api({
      "/api/auth/yo": ok(POR_CONFIRMAR),
      "/api/me/perfil": () => ok({ nombre: "Juan Excel", cedula: null, nivel: "sin_dato", siglas: null, telefono: null, confirmarNombre: true }),
      "PATCH /api/me/perfil": () => ok({ rol: "mvz", perfilCompleto: true, nombre: "Juan Pérez García" }),
      ...PANEL,
    });
    renderApp("/panel/perfil");
    const form = await screen.findByRole("form", { name: "Mi perfil" });
    expect(screen.queryByRole("dialog", { name: "Confirma tu nombre" })).toBeNull();
    const input = within(form).getByLabelText("Nombre completo");
    expect(input).toHaveValue("Juan Excel");
    expect(input).not.toHaveAttribute("readonly");
    fireEvent.change(input, { target: { value: "Juan Pérez García" } });
    fireEvent.click(within(form).getByRole("button", { name: "Guardar perfil" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/panel$/));
    expect(de(ll, "PATCH", "/api/me/perfil")[0]!.body).toMatchObject({ nombre: "Juan Pérez García" });
    expect(getCuenta()).toMatchObject({ nombre: "Juan Pérez García", confirmarNombre: false });
  });

  it("en inglés no quedan textos sin traducir en el modal de confirmación de nombre (K-11)", async () => {
    session.setLang("en");
    api({ "/api/auth/yo": ok({ rol: "mvz", perfilCompleto: true, nombre: "Juan Excel", confirmarNombre: true }), ...PANEL });
    clearMissing();
    renderApp("/panel");
    expect(await screen.findByRole("dialog", { name: "Confirm your name" })).toHaveTextContent(/certificates/);
    expect(getMissing()).toEqual([]);
  });

  it("en inglés no quedan textos sin traducir (login, recuperación, perfil y aviso del equipo)", async () => {
    session.setLang("en");
    api({
      "/api/auth/yo": ok(INCOMPLETO),
      "POST /api/auth/sesion": () => ({ status: 401, body: { error: AUTH_MENSAJES.credencialesInvalidas } }),
      "POST /api/auth/recuperar": () => ({ status: 202, body: { mensaje: AUTH_MENSAJES.recuperacionEnviada } }),
      ...PANEL,
    });
    clearMissing();
    renderApp("/panel/perfil");
    const form = await screen.findByRole("form", { name: "My profile" });
    fireEvent.click(within(form).getByRole("button", { name: "Save profile" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Enter your full name.");
    act(() => session.setRole(null));
    const d = await screen.findByRole("dialog", { name: "Your vet account" });
    fireEvent.change(within(d).getByLabelText("Email"), { target: { value: "mvz1@ficticio.test" } });
    fireEvent.change(within(d).getByLabelText("Password"), { target: { value: "x" } });
    fireEvent.click(within(d).getByRole("button", { name: "Sign in" }));
    expect(await within(d).findByRole("alert")).toHaveTextContent("Incorrect email or password");
    fireEvent.click(within(d).getByRole("button", { name: "Forgot your password?" }));
    fireEvent.click(within(d).getByRole("button", { name: "Send instructions" }));
    fireEvent.click(within(d).getByRole("button", { name: "Back to sign in" }));
    /* El acceso del equipo ya no se ofrece desde el login de médico; se abre al entrar a /admin. */
    act(() => openLogin({ role: "admin", dest: "/admin" }));
    expect(await screen.findByRole("dialog", { name: "Admin · team access" })).toHaveTextContent("two-factor");
    expect(getMissing()).toEqual([]);
  });
});

/* Webinar con sesión real: nada simulado y sin asistencia mientras no se mida (la API responde 409). */
const enVivo = (): WebinarSummary => {
  const inicio = new Date(Date.now() - 10 * 60_000);
  return {
    slug: "proximo",
    titulo: "Webinar ficticio",
    subtitulo: "",
    tituloEn: "",
    subtituloEn: "",
    descripcion: "",
    descripcionEn: "",
    grado: "MVZ",
    ponente: "Ponente ficticio",
    inicio: inicio.toISOString(),
    fecha: "01/01/2099",
    hora: "20:00",
    duracion: 90,
    umbral: 45,
    flyer: null,
    modo: "cloudflare",
    publicado: true,
    categoria: "",
    especie: null,
  };
};
const estadoWebinar = (over: Partial<MyWebinarStatus> = {}): MyWebinarStatus => ({
  slug: "proximo",
  registrado: true,
  asistio: false,
  youtube: null,
  puntos: 0,
  constancia: null,
  asistenciaDisponible: false,
  ...over,
});

describe("webinars con VITE_AUTH_MODE=supabase", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_AUTH_MODE", "supabase");
    session.reset();
  });

  it("sala en vivo sin simulación: sin 'Vista del demo', sin 'Simular', sin conectados ni preguntas de ejemplo; dice que la asistencia no se mide", async () => {
    const ll = api({ "/api/auth/yo": ok(COMPLETO), "/api/webinars": ok([enVivo()]), "/api/me/webinars/proximo": ok(estadoWebinar()) });
    renderApp("/webinar/proximo");
    expect(await screen.findByText(ASISTENCIA_SIN_MEDICION)).toBeInTheDocument();
    expect(screen.getByText("EN VIVO")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Vista del demo" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Simular/ })).toBeNull();
    expect(screen.queryByText("342 conectados")).toBeNull();
    expect(screen.queryByText("MVZ Paola R.")).toBeNull();
    expect(screen.getByText("El reproductor de la transmisión todavía no está conectado en esta versión.")).toBeInTheDocument();
    expect(de(ll, "POST", "/api/me/webinars/proximo/asistencia")).toEqual([]);
    const est = de(ll, "GET", "/api/me/webinars/proximo")[0]!;
    expect(est.credentials).toBe("include");
    expect(est.headers[DEMO_ROLE_HEADER]).toBeUndefined();
  });

  it("webinar concluido: sin grabación de ejemplo y con el aviso de asistencia", async () => {
    const w = { ...enVivo(), inicio: new Date(Date.now() - 3 * 60 * 60_000).toISOString() };
    api({ "/api/auth/yo": ok(COMPLETO), "/api/webinars": ok([w]), "/api/me/webinars/proximo": ok(estadoWebinar()) });
    renderApp("/webinar/proximo");
    expect(await screen.findByText(ASISTENCIA_SIN_MEDICION)).toBeInTheDocument();
    expect(screen.queryByText("Grabación · ejemplo")).toBeNull();
  });

  it("registro: POST /registro con la cookie de la cuenta real", async () => {
    const w = { ...enVivo(), inicio: "2099-12-15T20:00:00-06:00" };
    let reg = false;
    const ll = api({
      "/api/auth/yo": ok(COMPLETO),
      "/api/webinars": ok([w]),
      "/api/me/webinars/proximo": () => ok(estadoWebinar({ registrado: reg })),
      "POST /api/me/webinars/proximo/registro": () => ((reg = true), ok(estadoWebinar())),
    });
    renderApp("/webinar/proximo");
    fireEvent.click(await screen.findByRole("button", { name: /^Registrarme$/ }));
    expect(await screen.findByText("Ya estás registrado")).toBeInTheDocument();
    const [p] = de(ll, "POST", "/api/me/webinars/proximo/registro");
    expect(p!.credentials).toBe("include");
    expect(p!.headers[DEMO_ROLE_HEADER]).toBeUndefined();
  });

  it("en inglés no quedan textos sin traducir en la sala real ni en los avisos nuevos", async () => {
    session.setLang("en");
    api({ "/api/health": ok({ ok: true, version: "2.5.0", auth: "demo" }), "/api/auth/yo": ok(COMPLETO), "/api/webinars": ok([enVivo()]), "/api/me/webinars/proximo": ok(estadoWebinar()) });
    clearMissing();
    renderApp("/webinar/proximo");
    expect(await screen.findByText(/Live attendance isn't measured/)).toBeInTheDocument();
    expect(await screen.findByText(/Inconsistent configuration/)).toBeInTheDocument();
    expect(getMissing()).toEqual([]);
  });

  it("en inglés: error de verificación y aviso de administrador", async () => {
    session.setLang("en");
    api({ "/api/auth/yo": { status: 404, body: { error: "No encontrado" } } });
    clearMissing();
    renderApp("/admin");
    expect(await screen.findByText(/We couldn't verify your session/)).toBeInTheDocument();
    expect(getMissing()).toEqual([]);
  });
});

describe("VITE_AUTH_MODE=demo (por defecto)", () => {
  it("aviso de configuración: web en demo con API en sesión real", async () => {
    api({ "/api/health": ok({ ok: true, version: "2.5.0", auth: "supabase" }) });
    renderApp("/");
    expect(await screen.findByText(AVISO_WEB_DEMO)).toBeInTheDocument();
  });

  it("el webinar del demo conserva la simulación (vista forzada y botón Simular)", async () => {
    api({ "/api/webinars": ok([{ ...enVivo(), inicio: "2099-12-15T20:00:00-06:00" }]), "/api/me/webinars/proximo": ok(estadoWebinar({ asistenciaDisponible: true })) });
    act(() => session.login("mvz"));
    renderApp("/webinar/proximo");
    fireEvent.click(await screen.findByRole("button", { name: "En vivo" }));
    expect(await screen.findByRole("button", { name: "Simular 45 minutos vistos" })).toBeInTheDocument();
  });

  it("envía X-Demo-Role y cookies, no consulta /api/auth/yo y /panel inicia la sesión simulada como siempre", async () => {
    const ll = api({ "/api/sesion": ok({ rol: "mvz", usuario: { name: "Dra. Laura Méndez", email: "laura@x.mx", initials: "LM" }, puntos: 0 }), ...PANEL });
    renderApp("/panel");
    await waitFor(() => expect(getSession().role).toBe("mvz"));
    await waitFor(() => expect(de(ll, "GET", "/api/me/cursos").length).toBeGreaterThan(0));
    const cursos = de(ll, "GET", "/api/me/cursos")[0]!;
    expect(cursos.headers[DEMO_ROLE_HEADER]).toBe("mvz");
    expect(cursos.credentials).toBe("include");
    expect(de(ll, "GET", "/api/auth/yo")).toEqual([]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("/panel/perfil no existe en demo: muestra el inicio del panel y no hay pestaña Mi perfil", async () => {
    api({ ...PANEL });
    renderApp("/panel/perfil");
    expect(await screen.findByRole("heading", { name: /Buenos días|Buenas tardes|Buenas noches/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Mi perfil" })).toBeNull();
  });

  it("el login del demo conserva los datos escritos y la pestaña Crear cuenta", async () => {
    api({});
    renderApp("/");
    fireEvent.click(screen.getAllByRole("button", { name: /Iniciar sesión|Entrar/ })[0]!);
    const d = await dialogo();
    expect(within(d).getByRole("tab", { name: "Crear cuenta" })).toBeInTheDocument();
    /* La pestaña Crear cuenta también tiene un campo Correo (oculto): el primero es el de Entrar. */
    expect(within(d).getAllByLabelText("Correo")[0]).not.toHaveValue("");
  });
});
