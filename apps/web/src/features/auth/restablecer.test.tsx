/* /restablecer (VITE_AUTH_MODE=supabase): fijar la contraseña nueva desde el correo de recuperación.
   El fetch simulado responde como la API (packages/shared/src/auth.ts). Solo datos ficticios. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_MENSAJES } from "@kiron/shared";
import { clearMissing, getMissing } from "../../i18n";
import { session } from "../../state/session";
import { redirectTarget } from "../../app/redirects";
import { renderApp } from "../../test/utils";
import { NO_COINCIDEN, RESTABLECER_SOLO_REAL } from "./Restablecer";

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

const TOKEN = "f".repeat(56);
const SIN_SESION: Respuesta = { status: 401, body: { error: AUTH_MENSAJES.sinSesion } };
const NUEVA = "Nueva-Clave-Ficticia-1";
const donde = () => screen.getByTestId("location").textContent;
const posts = (ll: Llamada[]) => ll.filter((l) => l.method === "POST" && l.path === "/api/auth/restablecer");

async function guardar(password: string, confirmar = password) {
  const f = await screen.findByRole("form", { name: "Restablecer contraseña" });
  fireEvent.change(within(f).getByLabelText("Contraseña nueva"), { target: { value: password } });
  fireEvent.change(within(f).getByLabelText("Confirma la contraseña nueva"), { target: { value: confirmar } });
  fireEvent.click(within(f).getByRole("button", { name: "Guardar contraseña" }));
  return f;
}

describe("/restablecer con sesión real", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_AUTH_MODE", "supabase");
    session.reset();
  });

  it("toma el token una vez, lo quita de la URL, guarda y ofrece iniciar sesión", async () => {
    const ll = api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/restablecer": { status: 200, body: { mensaje: AUTH_MENSAJES.passwordRestablecida } } });
    renderApp(`/restablecer?token_hash=${TOKEN}&type=recovery`);
    await waitFor(() => expect(donde()).toBe("/restablecer"));
    await guardar(NUEVA);
    expect(await screen.findByText(AUTH_MENSAJES.passwordRestablecida)).toBeInTheDocument();
    expect(posts(ll).map((l) => l.body)).toEqual([{ token: TOKEN, password: NUEVA }]);
    fireEvent.click(within(document.getElementById("view")!).getByRole("button", { name: "Iniciar sesión" }));
    expect(await screen.findByRole("dialog", { name: "Tu cuenta de médico" })).toBeInTheDocument();
  });

  it("valida antes de enviar: política y confirmación (no gasta el enlace)", async () => {
    const ll = api({ "/api/auth/yo": SIN_SESION });
    renderApp(`/restablecer?token_hash=${TOKEN}&type=recovery`);
    const f = await guardar("corta");
    expect(within(f).getByRole("alert")).toHaveTextContent(AUTH_MENSAJES.passwordPolitica);
    await guardar(NUEVA, NUEVA + "x");
    expect(within(f).getByRole("alert")).toHaveTextContent(NO_COINCIDEN);
    expect(posts(ll)).toEqual([]);
  });

  it("enlace vencido o ya usado (400 de la API): pide uno nuevo y abre el modal en Recuperar contraseña", async () => {
    api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/restablecer": { status: 400, body: { error: AUTH_MENSAJES.enlaceInvalido } } });
    renderApp(`/restablecer?token_hash=${TOKEN}&type=recovery`);
    await guardar(NUEVA);
    expect(await screen.findByText(AUTH_MENSAJES.enlaceInvalido)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pedir un enlace nuevo" }));
    const d = await screen.findByRole("dialog", { name: "Tu cuenta de médico" });
    expect(within(d).getByRole("form", { name: "Recuperar contraseña" })).toBeInTheDocument();
  });

  it("sin token o con token mal formado: aviso de enlace inválido, sin formulario", async () => {
    const ll = api({ "/api/auth/yo": SIN_SESION });
    renderApp("/restablecer?token_hash=no%20valido&type=recovery");
    expect(await screen.findByText(AUTH_MENSAJES.enlaceInvalido)).toBeInTheDocument();
    expect(screen.queryByLabelText("Contraseña nueva")).toBeNull();
    expect(posts(ll)).toEqual([]);
  });

  it("servicio caído (503): muestra el motivo y deja reintentar", async () => {
    api({ "/api/auth/yo": SIN_SESION, "POST /api/auth/restablecer": { status: 503, body: { error: "Servicio no disponible. Intenta de nuevo en unos minutos." } } });
    renderApp(`/restablecer?token_hash=${TOKEN}&type=recovery`);
    const f = await guardar(NUEVA);
    await waitFor(() => expect(within(f).getByRole("alert")).toHaveTextContent("Servicio no disponible"));
    expect(within(f).getByRole("button", { name: "Guardar contraseña" })).toBeEnabled();
  });

  it("todos los textos tienen traducción al inglés", async () => {
    api({ "/api/auth/yo": SIN_SESION });
    session.setLang("en");
    clearMissing();
    renderApp(`/restablecer?token_hash=${TOKEN}&type=recovery`);
    expect(await screen.findByRole("button", { name: "Save password" })).toBeInTheDocument();
    await guardar(NUEVA, "otra").catch(() => {});
    expect(getMissing()).toEqual([]);
  });
});

describe("/restablecer en modo demo", () => {
  it("avisa que solo existe con la sesión real", async () => {
    api({});
    renderApp(`/restablecer?token_hash=${TOKEN}&type=recovery`);
    expect(await screen.findByText(RESTABLECER_SOLO_REAL)).toBeInTheDocument();
  });
});

describe("enlace que llegó a otra ruta", () => {
  it("se redirige a /restablecer con los mismos parámetros", () => {
    expect(redirectTarget("/", `?token_hash=${TOKEN}&type=recovery`, "")).toBe(`/restablecer?token_hash=${TOKEN}&type=recovery`);
    expect(redirectTarget("/restablecer", `?token_hash=${TOKEN}&type=recovery`, "")).toBeNull();
    expect(redirectTarget("/", `?token_hash=${TOKEN}&type=magiclink`, "")).toBeNull();
  });
});
