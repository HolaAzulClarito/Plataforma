/* Inicio de sesión: modal (demo o real según VITE_AUTH_MODE), enlaces que piden sesión y acciones de la sesión real. */
export { openLogin, requireSession, GatedLink, type LoginOptions } from "./LoginModal";
export { cargarSesion, cerrarSesion, completarPerfil, confirmarNombrePerfil, mensajeDeError } from "./sesionReal";
export { confirmarCerrarSesion } from "./salir";
export { SesionRealBoot } from "./SesionRealBoot";
export { ModoAuthAviso } from "./ModoAuthAviso";
