/* Cuenta de la sesión real (VITE_AUTH_MODE=supabase). El rol vive en session.role, como en el demo; aquí va lo demás
   que responde la API (SesionInfo): nombre y si el perfil está completo, y si ya se consultó GET /api/auth/yo.
   No se guarda en sessionStorage: la fuente de verdad es la cookie httpOnly, que la web no puede leer. */
import type { DatoPendiente, SesionInfo } from "@kiron/shared";
import { createStore, useStore } from "./createStore";
import { session } from "./session";

export interface CuentaState {
  /* true cuando ya se sabe si hay sesión (respondió /api/auth/yo, se inició o se cerró la sesión). */
  verificada: boolean;
  nombre: string | null;
  perfilCompleto: boolean;
  /* Foto de perfil (URL), o null sin foto. Se actualiza al subirla o quitarla en Mi perfil. */
  foto: string | null;
  /* Datos que le faltan al perfil (nombre, teléfono): el panel muestra un aviso para actualizarlos. */
  pendientes: DatoPendiente[];
  /* true cuando el usuario debe confirmar o corregir su nombre en el primer acceso (K-11). */
  confirmarNombre: boolean;
  /* No se pudo saber si hay sesión (API caída, sin sesión real activada, respuesta inesperada). No es "sin sesión":
     se muestra el motivo con opción de reintentar en vez de pedir el inicio de sesión. */
  error: string | null;
}

const INICIAL: CuentaState = {
  verificada: false,
  nombre: null,
  perfilCompleto: false,
  foto: null,
  pendientes: [],
  confirmarNombre: false,
  error: null,
};

export const cuentaStore = createStore<CuentaState>(INICIAL);
export const useCuenta = () => useStore(cuentaStore);
export const getCuenta = () => cuentaStore.get();

/* Aplica la respuesta de la API (o null si no hay sesión) a la cuenta y al rol. */
export function aplicarSesion(info: SesionInfo | null): void {
  cuentaStore.set({
    verificada: true,
    nombre: info?.nombre ?? null,
    perfilCompleto: info?.perfilCompleto ?? false,
    foto: info?.foto ?? null,
    pendientes: info?.pendientes ?? [],
    confirmarNombre: info?.confirmarNombre === true,
    error: null,
  });
  session.aplicarRolDeApi(info?.rol ?? null);
}

/* GET /api/auth/yo falló por algo distinto de un 401: no hay sesión en esta pestaña y se guarda el motivo. */
export function fallaVerificacion(motivo: string): void {
  cuentaStore.set({ verificada: true, nombre: null, perfilCompleto: false, foto: null, pendientes: [], confirmarNombre: false, error: motivo });
  session.setRole(null);
}

/* Reintento de la verificación: vuelve a "Verificando tu sesión…". */
export function reiniciarVerificacion(): void {
  cuentaStore.set(INICIAL);
}

/* Sesión cerrada: borra los datos de la cuenta sin tocar el rol (session.signOut lo quita al salir de la zona privada). */
export function limpiarCuenta(): void {
  cuentaStore.set({ verificada: true, nombre: null, perfilCompleto: false, foto: null, pendientes: [], confirmarNombre: false, error: null });
}

/* La foto cambió en Mi perfil: el encabezado y la barra del panel la muestran sin volver a pedir la sesión. */
export function fijarFotoCuenta(foto: string | null): void {
  cuentaStore.set({ ...cuentaStore.get(), foto });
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
