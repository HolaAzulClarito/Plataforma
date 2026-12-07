/* Sesión de interfaz: idioma, aviso de demo y rol.
   Se guarda en sessionStorage (como el demo: se conserva al recargar dentro de la misma pestaña).
   - VITE_AUTH_MODE=demo: rol simulado (ADR-003); viaja a la API en el encabezado DEMO_ROLE_HEADER.
   - VITE_AUTH_MODE=supabase: el rol sale de la API (GET /api/auth/yo y POST /api/auth/sesion, state/cuenta.ts) y no se
     lee ni se guarda en sessionStorage: la sesión es la cookie httpOnly. */
import type { Lang, Role } from "@kiron/shared";
import { esAuthReal } from "../lib/authMode";
import { createStore, useStore } from "./createStore";
import { toast } from "./toasts";

export interface SessionState {
  lang: Lang;
  demoHidden: boolean;
  role: Role | null;
}

/* Clave versionada: si cambia la forma del estado, sube la versión para no leer datos viejos. */
export const SESSION_KEY = "kiron-web-v25";
export const DEFAULT_SESSION: SessionState = { lang: "es", demoHidden: false, role: null };

function read(): SessionState {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return DEFAULT_SESSION;
    const v = JSON.parse(raw) as Partial<SessionState>;
    return {
      lang: v.lang === "en" ? "en" : "es",
      demoHidden: v.demoHidden === true,
      role: !esAuthReal() && (v.role === "mvz" || v.role === "admin") ? v.role : null,
    };
  } catch {
    return DEFAULT_SESSION;
  }
}

function persist(s: SessionState): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(esAuthReal() ? { ...s, role: null } : s));
  } catch {
    /* Modo privado o almacenamiento bloqueado: la sesión vive solo en memoria. */
  }
}

export const sessionStore = createStore<SessionState>(read());
sessionStore.subscribe(() => persist(sessionStore.get()));

/* El router registra aquí su navigate para que las acciones puedan redirigir. */
let navigator: ((to: string) => void) | null = null;
export function setNavigator(fn: ((to: string) => void) | null): void {
  navigator = fn;
}
const go = (to: string) => navigator?.(to);
/* Navega desde fuera de un componente (acciones, stubs). No hace nada si el router aún no se montó. */
export const navigate = (to: string): void => go(to);

const patch = (p: Partial<SessionState>) => sessionStore.set((s) => ({ ...s, ...p }));

/* Salida en curso. El rol se quita hasta que el router ya pintó una ruta pública (avisarRuta, desde RouteEffects): si se
   quitara con /panel o /admin todavía en pantalla, RequireRole abriría el inicio de sesión (sesión real) o volvería a
   iniciar la simulada (demo). React Router navega dentro de una transición y puede tardar más de un ciclo, así que no
   basta con esperar un setTimeout. */
const esPrivada = (pathname: string) => /^\/(panel|admin)(\/|$)/.test(pathname);
let rutaActual: string | null = null;
let salidaPendiente: ReturnType<typeof setTimeout> | null = null;
/* Si la navegación no llega (router desmontado), la sesión se cierra igual pasado este tiempo. */
const ESPERA_MAX_SALIDA_MS = 1500;

const completarSalida = () => {
  if (salidaPendiente) clearTimeout(salidaPendiente);
  salidaPendiente = null;
  patch({ role: null });
  toast("Sesión cerrada");
};

/* RouteEffects avisa cada ruta ya pintada. Si hay una salida en curso y la ruta ya es pública, se completa. */
export function avisarRuta(pathname: string): void {
  rutaActual = pathname;
  if (salidaPendiente && !esPrivada(pathname)) completarSalida();
}

/* ¿El rol actual cubre el rol pedido? admin también puede ver lo de mvz, como en el demo (APP.gate). */
export function hasRole(current: Role | null, needed: Role): boolean {
  return needed === "mvz" ? current !== null : current === "admin";
}

export const session = {
  /* Inicia la sesión simulada y, si se indica, navega a redirect. */
  login(role: Role, redirect?: string | null): void {
    patch({ role });
    if (redirect) go(redirect);
  },
  /* Fija el rol sin navegar ni avisar (la sesión real lo toma de la API: state/cuenta.ts). */
  setRole(role: Role | null): void {
    patch({ role });
  },
  /* Cierra la sesión y vuelve al inicio. */
  logout(): void {
    patch({ role: null });
    go("/");
    toast("Sesión cerrada");
  },
  /* "Salir" desde cualquier pantalla (encabezado, menú móvil, administrador). Desde una ruta pública cierra de inmediato.
     Desde /panel o /admin navega al inicio y cierra la sesión cuando la ruta pública ya está pintada (avisarRuta). */
  signOut(): void {
    if (!navigator || rutaActual === null || !esPrivada(rutaActual)) return session.logout();
    if (salidaPendiente) return;
    salidaPendiente = setTimeout(completarSalida, ESPERA_MAX_SALIDA_MS);
    go("/");
  },
  setLang(lang: Lang): void {
    patch({ lang });
  },
  toggleLang(): void {
    const lang: Lang = sessionStore.get().lang === "es" ? "en" : "es";
    patch({ lang });
    toast(lang === "en" ? "Versión en inglés" : "Versión en español");
  },
  hideDemo(): void {
    patch({ demoHidden: true });
  },
  /* Comportamiento heredado (route() del demo): entrar a /panel o /admin sin el rol inicia la sesión simulada.
     Con la sesión real no hace nada: RequireRole abre el inicio de sesión. */
  ensureRole(role: Role): void {
    if (esAuthReal()) return;
    if (!hasRole(sessionStore.get().role, role)) patch({ role });
  },
  /* Solo para tests. */
  reset(): void {
    if (salidaPendiente) clearTimeout(salidaPendiente);
    salidaPendiente = null;
    rutaActual = null;
    sessionStore.set(DEFAULT_SESSION);
  },
};

export const useSession = () => useStore(sessionStore);
/* Lee el estado fuera de React (cliente de API, acciones). */
export const getSession = () => sessionStore.get();
