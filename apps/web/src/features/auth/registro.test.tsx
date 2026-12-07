/* Registro de médicos (pestaña Crear cuenta) y activación de la cuenta en /confirmar, con VITE_AUTH_MODE=supabase.
   El fetch simulado responde como la API (packages/shared/src/auth.ts). Solo datos ficticios. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_MENSAJES } from "@kiron/shared";
import { redirectTarget } from "../../app/redirects";
import { clearMissing, getMissing } from "../../i18n";
import { getSession, session } from "../../state/session";
import { renderApp } from "../../test/utils";
import { CONFIRMAR_SOLO_REAL } from "./Confirmar";
import { openLogin } from "./LoginModal";
import { FALTA_PRIVACIDAD, NO_COINCIDEN } from "./LoginReal";

type Respuesta = { status: number; body?: unknown };
interface Llamada {
  method: string;
  path: string;
  body: unknown;
}

function api(rutas: Record<string, Respuesta>): Llamada[] {
  const llamadas: Llamada[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const path = String(input).split("?")[0]!;
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
      llamadas.push({ method, path, body });
      const r = rutas[`${method} ${path}`] ?? rutas[path] ?? { status: 404, body: { error: "No encontrado" } };
      return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
    }),
  );
  return llamadas;
}

const SIN_SESION: Respuesta = { status: 401, body: { error: AUTH_MENSAJES.sinSesion } };
const CLAVE = "Clave-Ficticia-123";
const CORREO = "persona.nueva@ficticio.test";
const TOKEN = "a".repeat(56);
const posts = (ll: Llamada[], path: string) => ll.filter((l) => l.method === "POST" && l.path === path);
const donde = () => screen.getByTestId("location").textContent;

async function abrirRegistro() {
  openLogin({ role: "mvz", stay: true, signup: true });
  const d = await screen.findByRole("dialog", { name: "Tu cuenta de médico" });
  return within(d).getByRole("form", { name: "Crear cuenta" });
}

function llenar(f: HTMLElement, { privacidad = true, confirmar = CLAVE, cedula = "1234567" } = {}) {
  const w = within(f);
  fireEvent.change(w.getByLabelText("Nombre completo"), { target: { value: "Persona Ficticia" } });
  fireEvent.change(w.getByLabelText("Correo"), { target: { value: CORREO } });
  fireEvent.change(w.getByLabelText("Contraseña"), { target: { value: CLAVE } });
  fireEvent.change(w.getByLabelText("Confirma la contraseña"), { target: { value: confirmar } });
  fireEvent.change(w.getByLabelText(/Cédula profesional/), { target: { value: cedula } });
  fireEvent.change(w.getByLabelText("Nivel académico"), { target: { value: "estudiante" } });
  if (privacidad) fireEvent.click(w.getByRole("checkbox"));
}

describe("Crear cuenta con sesión real", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_AUTH_MODE", "supabase");
    session.reset();
  });

  it("Registrarse abre la pestaña Crear cuenta; al enviar manda los datos y pide revisar el correo", async () => {
    const ll = api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/registro": { status: 202, body: { mensaje: AUTH_MENSAJES.registroEnviado } } });
    renderApp("/");
    fireEvent.click((await screen.findAllByRole("button", { name: "Registrarse" }))[0]!);
    const d = await screen.findByRole("dialog", { name: "Tu cuenta de médico" });
    expect(within(d).getByRole("tab", { name: "Crear cuenta" })).toHaveAttribute("aria-selected", "true");
    const f = within(d).getByRole("form", { name: "Crear cuenta" });
    llenar(f);
    fireEvent.click(within(f).getByRole("button", { name: "Crear cuenta" }));
    expect(await within(d).findByText(AUTH_MENSAJES.registroEnviado)).toBeInTheDocument();
    expect(posts(ll, "/api/auth/registro").map((l) => l.body)).toEqual([
      { nombre: "Persona Ficticia", email: CORREO, password: CLAVE, cedula: "1234567", nivel: "estudiante", aceptaPrivacidad: true },
    ]);
    /* No se inicia sesión: la cuenta se activa desde el correo. */
    expect(getSession().role).toBeNull();
    fireEvent.click(within(d).getByRole("button", { name: "Volver a iniciar sesión" }));
    expect(within(d).getByRole("form", { name: "Iniciar sesión" })).toBeInTheDocument();
    expect(within(d).getByLabelText("Correo")).toHaveValue(CORREO);
  });

  it("valida antes de enviar: aviso de privacidad, confirmación, cédula y campos vacíos", async () => {
    const ll = api({ "/api/auth/yo": SIN_SESION });
    renderApp("/");
    const f = await abrirRegistro();
    const enviar = () => fireEvent.click(within(f).getByRole("button", { name: "Crear cuenta" }));
    enviar();
    expect(within(f).getByRole("alert")).toHaveTextContent("Escribe tu nombre completo.");
    llenar(f, { privacidad: false });
    enviar();
    expect(within(f).getByRole("alert")).toHaveTextContent(FALTA_PRIVACIDAD);
    fireEvent.click(within(f).getByRole("checkbox"));
    fireEvent.change(within(f).getByLabelText("Confirma la contraseña"), { target: { value: "otra" } });
    enviar();
    expect(within(f).getByRole("alert")).toHaveTextContent(NO_COINCIDEN);
    fireEvent.change(within(f).getByLabelText("Confirma la contraseña"), { target: { value: CLAVE } });
    fireEvent.change(within(f).getByLabelText(/Cédula profesional/), { target: { value: "12A" } });
    enviar();
    expect(within(f).getByRole("alert")).toHaveTextContent(AUTH_MENSAJES.cedulaInvalida);
    expect(posts(ll, "/api/auth/registro")).toEqual([]);
  });

  it("servicio caído o límite: muestra el motivo y deja reintentar", async () => {
    api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/registro": { status: 429, body: { error: AUTH_MENSAJES.demasiadosIntentos } } });
    renderApp("/");
    const f = await abrirRegistro();
    llenar(f);
    fireEvent.click(within(f).getByRole("button", { name: "Crear cuenta" }));
    await waitFor(() => expect(within(f).getByRole("alert")).toHaveTextContent(AUTH_MENSAJES.demasiadosIntentos));
    expect(within(f).getByRole("button", { name: "Crear cuenta" })).toBeEnabled();
  });

  it("todos los textos del registro tienen traducción al inglés", async () => {
    api({ "/api/auth/yo": SIN_SESION });
    session.setLang("en");
    clearMissing();
    renderApp("/");
    openLogin({ role: "mvz", stay: true, signup: true });
    const f = await screen.findByRole("form", { name: "Create account" });
    fireEvent.click(within(f).getByRole("button", { name: "Create account" }));
    expect(getMissing()).toEqual([]);
  });
});

describe("/confirmar con sesión real", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_AUTH_MODE", "supabase");
    session.reset();
  });

  it("quita el token de la URL, activa con el botón (no al cargar) y entra al panel", async () => {
    const ll = api({
      "/api/auth/yo": SIN_SESION,
      "POST /api/auth/confirmar": { status: 200, body: { rol: "mvz", perfilCompleto: true, nombre: "Persona Ficticia" } },
    });
    renderApp(`/confirmar?token_hash=${TOKEN}&type=email`);
    await waitFor(() => expect(donde()).toBe("/confirmar"));
    expect(posts(ll, "/api/auth/confirmar")).toEqual([]);
    fireEvent.click(await screen.findByRole("button", { name: "Activar mi cuenta" }));
    await waitFor(() => expect(donde()).toBe("/panel"));
    expect(posts(ll, "/api/auth/confirmar").map((l) => l.body)).toEqual([{ token: TOKEN }]);
    expect(getSession().role).toBe("mvz");
  });

  it("perfil incompleto: va a Mi perfil", async () => {
    api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/confirmar": { status: 200, body: { rol: "mvz", perfilCompleto: false, nombre: null } } });
    renderApp(`/confirmar?token_hash=${TOKEN}&type=signup`);
    fireEvent.click(await screen.findByRole("button", { name: "Activar mi cuenta" }));
    await waitFor(() => expect(donde()).toBe("/panel/perfil"));
  });

  it("enlace vencido (400) o sin token: ofrece iniciar sesión o registrarse de nuevo", async () => {
    api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/confirmar": { status: 400, body: { error: AUTH_MENSAJES.confirmacionInvalida } } });
    renderApp(`/confirmar?token_hash=${TOKEN}&type=email`);
    fireEvent.click(await screen.findByRole("button", { name: "Activar mi cuenta" }));
    expect(await screen.findByText(AUTH_MENSAJES.confirmacionInvalida)).toBeInTheDocument();
    fireEvent.click(within(document.getElementById("view")!).getByRole("button", { name: "Crear cuenta" }));
    const d = await screen.findByRole("dialog", { name: "Tu cuenta de médico" });
    expect(within(d).getByRole("form", { name: "Crear cuenta" })).toBeInTheDocument();
  });

  it("token mal formado o de otro tipo: enlace inválido sin botón de activar", async () => {
    api({ "/api/auth/yo": SIN_SESION });
    renderApp("/confirmar?token_hash=no%20valido&type=email");
    expect(await screen.findByText(AUTH_MENSAJES.confirmacionInvalida)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Activar mi cuenta" })).toBeNull();
  });
});

describe("/confirmar en modo demo", () => {
  it("avisa que solo existe con la sesión real", async () => {
    api({});
    renderApp(`/confirmar?token_hash=${TOKEN}&type=email`);
    expect(await screen.findByText(CONFIRMAR_SOLO_REAL)).toBeInTheDocument();
  });
});

describe("enlace de alta que llegó a otra ruta", () => {
  it("se redirige a /confirmar con los mismos parámetros", () => {
    expect(redirectTarget("/", `?token_hash=${TOKEN}&type=email`, "")).toBe(`/confirmar?token_hash=${TOKEN}&type=email`);
    expect(redirectTarget("/", `?token_hash=${TOKEN}&type=signup`, "")).toBe(`/confirmar?token_hash=${TOKEN}&type=signup`);
    expect(redirectTarget("/confirmar", `?token_hash=${TOKEN}&type=email`, "")).toBeNull();
  });
});
