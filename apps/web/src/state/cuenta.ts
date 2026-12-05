/* Cuenta de la sesión real (VITE_AUTH_MODE=supabase). El rol vive en session.role, como en el demo; aquí va lo demás
   que responde la API (SesionInfo): nombre y si el perfil está completo, y si ya se consultó GET /api/auth/yo.
   No se guarda en sessionStorage: la fuente de verdad es la cookie httpOnly, que la web no puede leer. */
import type { SesionInfo } from "@kiron/shared";
import { createStore, useStore } from "./createStore";
import { session } from "./session";

export interface CuentaState {
  /* true cuando ya se sabe si hay sesión (respondió /api/auth/yo, se inició o se cerró la sesión). */
  verificada: boolean;
  nombre: string | null;
  perfilCompleto: boolean;
}

const INICIAL: CuentaState = { verificada: false, nombre: null, perfilCompleto: false };

export const cuentaStore = createStore<CuentaState>(INICIAL);
export const useCuenta = () => useStore(cuentaStore);
export const getCuenta = () => cuentaStore.get();

/* Aplica la respuesta de la API (o null si no hay sesión) a la cuenta y al rol. */
export function aplicarSesion(info: SesionInfo | null): void {
  cuentaStore.set({ verificada: true, nombre: info?.nombre ?? null, perfilCompleto: info?.perfilCompleto ?? false });
  session.setRole(info?.rol ?? null);
}

/* Sesión cerrada: borra los datos de la cuenta sin tocar el rol (session.signOut lo quita al salir de la zona privada). */
export function limpiarCuenta(): void {
  cuentaStore.set({ verificada: true, nombre: null, perfilCompleto: false });
}

/* Iniciales para el avatar: "María López Ruiz" -> "ML". Sin nombre, null. */
export function iniciales(nombre: string | null): string | null {
  const partes = (nombre ?? "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return null;
  return partes
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/* Solo para tests. */
export const resetCuenta = (): void => cuentaStore.set(INICIAL);
