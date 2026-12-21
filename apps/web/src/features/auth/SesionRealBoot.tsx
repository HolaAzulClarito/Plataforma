/* Arranque de la sesión real (VITE_AUTH_MODE=supabase). Va una sola vez dentro del router (AppShell):
   - Al montar consulta GET /api/auth/yo para saber si la cookie de sesión sigue viva.
   - Registra el manejador de 401 de lib/api.ts: la sesión venció o se cerró en otro lado. Borra la sesión local y pide
     entrar otra vez. En /panel y /admin no abre el modal aquí: RequireRole lo abre con el destino correcto.
   - Si la cuenta tiene pendiente confirmar su nombre en el primer acceso (K-11), abre ConfirmarNombreModal.
   Con VITE_AUTH_MODE=demo no hace nada. */
import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { clearApiCache, setAlNoAutorizado } from "../../lib/api";
import { esAuthReal } from "../../lib/authMode";
import { aplicarSesion, useCuenta } from "../../state/cuenta";
import { toast } from "../../state/toasts";
import { ConfirmarNombreModal } from "./ConfirmarNombreModal";
import { openLogin } from "./LoginModal";
import { cargarSesion } from "./sesionReal";

const ZONA_PRIVADA = /^\/(panel|admin)(\/|$)/;

export function SesionRealBoot() {
  const { pathname } = useLocation();
  const { verificada, confirmarNombre, nombre } = useCuenta();
  const ruta = useRef(pathname);
  useEffect(() => {
    ruta.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (!esAuthReal()) return;
    void cargarSesion();
    setAlNoAutorizado(() => {
      clearApiCache();
      aplicarSesion(null);
      toast("Tu sesión terminó. Inicia sesión de nuevo.");
      if (!ZONA_PRIVADA.test(ruta.current)) openLogin({ stay: true });
    });
    return () => setAlNoAutorizado(null);
  }, []);

  if (esAuthReal() && verificada && confirmarNombre && pathname !== "/panel/perfil") {
    return <ConfirmarNombreModal nombreInicial={nombre ?? ""} />;
  }
  return null;
}
