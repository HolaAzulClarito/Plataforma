/* Cerrar sesión con confirmación (16/12/2026): desde el encabezado, el panel del médico y el administrador. */
import { confirmAction, textoConfirmacion } from "../../components/Confirmar";
import { cerrarSesion } from "./sesionReal";

export function confirmarCerrarSesion(antes?: () => void): void {
  antes?.();
  confirmAction({
    title: "Cerrar sesión",
    message: textoConfirmacion("¿Seguro que quieres cerrar sesión?"),
    confirm: "Cerrar sesión",
    onConfirm: () => cerrarSesion(),
  });
}
