/* Cliente HTTP tipado contra /api (contrato en packages/shared/src/api.ts).
   - Siempre con credentials: "include": con VITE_AUTH_MODE=supabase la sesión viaja en cookies httpOnly.
   - VITE_AUTH_MODE=demo: envía el rol simulado en DEMO_ROLE_HEADER. Con supabase no lo envía (la API lo ignora).
   - Con supabase, un 401 en /api/me/* o /api/admin/* (sesión vencida o cerrada en otro lado) llama al manejador que
     registra features/auth (borra la sesión local y abre el inicio de sesión). Los 401 de /api/auth/* no lo llaman: son
     respuestas esperadas (credenciales incorrectas, sin sesión al cargar).
   - Errores: la API responde { error }; aquí se lanza ApiError con ese mensaje y el status.
   - useApi<T>(path) para lecturas en componentes; apiPost/apiPatch/apiPut/apiDelete para escrituras. */
import { useCallback, useEffect, useState } from "react";
import { DEMO_ROLE_HEADER, type ApiError as ApiErrorBody } from "@kiron/shared";
import { getSession, useSession } from "../state/session";
import { esAuthReal } from "./authMode";

/* Origen de la API. Vacío = mismo dominio (desarrollo con el proxy de Vite).
   En un despliegue con la API aparte (Vercel + Render) se define VITE_API_URL=https://<servicio>.onrender.com en el build. */
export const API_ORIGIN = (import.meta.env.VITE_API_URL ?? "").trim().replace(/\/+$/, "");
export const API_BASE = API_ORIGIN + "/api";

export class ApiError extends Error {
  readonly status: number;
  /* Cuerpo JSON completo del error (p. ej. { error, pendientes } en un 409 al publicar); undefined si no era JSON. */
  readonly body: unknown;
  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

/* Lee un campo del cuerpo de un ApiError con su tipo esperado; undefined si no está. */
export function errorField<T>(e: unknown, key: string, is: (v: unknown) => v is T): T | undefined {
  if (!(e instanceof ApiError) || typeof e.body !== "object" || e.body === null) return undefined;
  const v = (e.body as Record<string, unknown>)[key];
  return is(v) ? v : undefined;
}

/* Ruta con el prefijo /api, sin el origen. */
const apiPath = (path: string) => (path.startsWith("/api/") ? path : "/api" + (path.startsWith("/") ? path : "/" + path));
const toUrl = (path: string) => API_ORIGIN + apiPath(path);

/* Manejador de 401 con sesión real (lo registra features/auth). */
let alNoAutorizado: ((path: string) => void) | null = null;
export function setAlNoAutorizado(fn: ((path: string) => void) | null): void {
  alNoAutorizado = fn;
}
const RUTAS_CON_SESION = /^\/api\/(me|admin)(\/|$)/;

export async function apiRequest<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const real = esAuthReal();
  const role = getSession().role;
  if (role && !real) headers[DEMO_ROLE_HEADER] = role;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(toUrl(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "include",
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError("No pudimos conectar con el servidor.", 0);
  }
  const text = await res.text();
  let data: unknown = undefined;
  let invalid = false;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      invalid = true;
    }
  }
  /* Un 200 que no es JSON (p. ej. el index.html del hosting cuando la API no está detrás de /api) es un error:
     si se tomara como éxito, la página quedaría en blanco sin aviso ni botón de reintentar. */
  if (res.ok && invalid) throw new ApiError("El servidor respondió en un formato inesperado.", res.status);
  if (!res.ok) {
    if (res.status === 401 && real && RUTAS_CON_SESION.test(apiPath(path).split("?")[0]!)) alNoAutorizado?.(path);
    const msg = (data as Partial<ApiErrorBody> | undefined)?.error;
    throw new ApiError(typeof msg === "string" && msg ? msg : `Error ${res.status}`, res.status, data);
  }
  if (method !== "GET") cache.clear();
  return data as T;
}

export const apiGet = <T>(path: string, signal?: AbortSignal) => apiRequest<T>("GET", path, undefined, signal);
export const apiPost = <T>(path: string, body?: unknown) => apiRequest<T>("POST", path, body ?? {});
export const apiPatch = <T>(path: string, body: unknown) => apiRequest<T>("PATCH", path, body);
export const apiPut = <T>(path: string, body: unknown) => apiRequest<T>("PUT", path, body);
export const apiDelete = <T = void>(path: string) => apiRequest<T>("DELETE", path);

/* Caché en memoria de lecturas GET por rol + ruta (acotada para búsquedas AJAX en vivo): evita parpadeos al volver a una página.
   Las lecturas públicas (catálogo, cursos, representantes, etc.) se consideran vigentes durante 30s para evitar peticiones redundantes
   al navegar entre secciones; las rutas privadas (/me, /admin, /auth) y cualquier refetch() explícito siempre revalidan. */
const CACHE_MAX = 120;
const PUBLIC_STALE_MS = 30_000;
const RUTAS_DINAMICAS = /^\/api\/(me|admin|auth)(\/|$)/;
const isPublicRead = (path: string) => !RUTAS_DINAMICAS.test(apiPath(path).split("?")[0]!);

interface CacheEntry {
  data: unknown;
  at: number;
}
const cache = new Map<string, CacheEntry>();
const setCache = (key: string, value: unknown) => {
  if (cache.has(key)) cache.delete(key);
  else if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { data: value, at: Date.now() });
};
const isFreshPublic = (key: string, path: string): boolean => {
  if (!isPublicRead(path)) return false;
  const entry = cache.get(key);
  return entry !== undefined && Date.now() - entry.at < PUBLIC_STALE_MS;
};
export const clearApiCache = () => cache.clear();

/* Ruta base sin rol ni query string: permite conservar los datos visibles mientras se revalida una búsqueda o filtro. */
const baseRoute = (key: string): string => {
  const path = key.slice(key.indexOf(" ") + 1);
  const q = path.indexOf("?");
  return q === -1 ? path : path.slice(0, q);
};

export interface ApiState<T> {
  data: T | undefined;
  error: string | null;
  /* Código HTTP del último error (0 = sin conexión), o null si no hubo error. */
  status: number | null;
  loading: boolean;
  refetch: () => void;
  /* Reemplaza los datos con los que ya devolvió otra petición (p. ej. un POST), sin volver a pedirlos. */
  mutate: (data: T) => void;
}

interface InnerState<T> {
  key: string | null;
  data: T | undefined;
  error: string | null;
  status: number | null;
  loading: boolean;
}

const initial = <T>(key: string | null, path: string | null): InnerState<T> => {
  const entry = key ? cache.get(key) : undefined;
  const fresh = key !== null && path !== null && isFreshPublic(key, path);
  return {
    key,
    data: entry ? (entry.data as T) : undefined,
    error: null,
    status: null,
    loading: key !== null && !fresh,
  };
};

/* Lee `path` (con o sin el prefijo /api). Con path = null no pide nada (lecturas condicionales).
   Vuelve a pedir cuando cambian la ruta o el rol. */
export function useApi<T>(path: string | null): ApiState<T> {
  const { role } = useSession();
  const key = path === null ? null : `${role ?? "-"} ${path}`;
  const [state, setState] = useState<InnerState<T>>(() => initial<T>(key, path));
  const [nonce, setNonce] = useState(0);

  /* Si cambió la llave, el estado anterior no aplica: se ajusta durante el render (patrón documentado de React). */
  if (state.key !== key) {
    const next = initial<T>(key, path);
    /* Si la ruta base coincide (cambió el rol o solo los parámetros de búsqueda/filtro), conserva los datos visibles
       mientras revalida para evitar parpadeos al teclear en los buscadores AJAX. */
    const sameEndpoint = state.key !== null && key !== null && baseRoute(state.key) === baseRoute(key);
    setState(sameEndpoint && next.data === undefined ? { ...next, data: state.data } : next);
  }

  useEffect(() => {
    if (key === null || path === null) return;
    if (nonce === 0 && isFreshPublic(key, path)) {
      setState((s) => (s.key === key && s.loading ? { ...s, loading: false } : s));
      return;
    }
    const ctrl = new AbortController();
    setState((s) => (s.key === key ? { ...s, loading: true, error: null, status: null } : s));
    apiGet<T>(path, ctrl.signal).then(
      (data) => {
        setCache(key, data);
        setState({ key, data, error: null, status: null, loading: false });
      },
      (e: unknown) => {
        if ((e as Error).name === "AbortError") return;
        const msg = e instanceof Error ? e.message : "Error";
        const status = e instanceof ApiError ? e.status : 0;
        setState((s) => ({ key, data: s.key === key ? s.data : undefined, error: msg, status, loading: false }));
      },
    );
    return () => ctrl.abort();
  }, [key, path, nonce]);

  const refetch = useCallback(() => setNonce((n) => n + 1), []);
  const mutate = useCallback(
    (data: T) => {
      if (key === null) return;
      setCache(key, data);
      setState({ key, data, error: null, status: null, loading: false });
    },
    [key],
  );
  return { data: state.data, error: state.error, status: state.status, loading: state.loading, refetch, mutate };
}
