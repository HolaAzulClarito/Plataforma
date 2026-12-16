/* Layouts:
   - PublicLayout: aviso de demo + encabezado + contenido (#view) + pie. Sitio, academia y webinars.
   - AppLayout: aviso de demo + encabezado + contenido, SIN pie. /panel/* y /admin/*.
   - RequireRole:
       VITE_AUTH_MODE=demo: comportamiento heredado del demo: entrar a /panel o /admin sin el rol inicia la sesión simulada.
       VITE_AUTH_MODE=supabase: espera a saber si hay sesión (GET /api/auth/yo); sin sesión abre el inicio de sesión con
       esta ruta como destino; con un rol que no alcanza (médico en /admin) muestra el aviso de permiso. Si la sesión no se
       pudo verificar (API caída o sin sesión real activada) muestra el motivo y "Reintentar", sin abrir el inicio de sesión.
       /admin sin sesión: el acceso del equipo exige doble factor y la API todavía lo rechaza; se dice así, sin formulario. */
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Outlet, useLocation } from "react-router";
import { AUTH_MENSAJES, type Role } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { cargarSesion, openLogin } from "../../features/auth";
import { useT } from "../../i18n";
import { ADMIN_SIN_2FA, adminSin2fa, esAuthReal } from "../../lib/authMode";
import { useReveal } from "../../lib/motion";
import { reiniciarVerificacion, useCuenta } from "../../state/cuenta";
import { hasRole, session, useSession } from "../../state/session";
import { Footer } from "./Footer";
import { Header } from "./Header";

function View({ main }: { main: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  /* El contenedor #view es estable (el revelado observa sus cambios); el hijo con key = pathname reinicia la
     animación de entrada de página en cada cambio de ruta, como el demo. */
  useReveal(ref);
  const inner = (
    <div className="page-enter" key={pathname}>
      <Outlet />
    </div>
  );
  return main ? (
    <main id="view" ref={ref} tabIndex={-1}>
      {inner}
    </main>
  ) : (
    <div id="view" ref={ref as RefObject<HTMLDivElement | null>} tabIndex={-1}>
      {inner}
    </div>
  );
}

export function PublicLayout() {
  return (
    <>
      <Header />
      <View main />
      <Footer />
    </>
  );
}

/* En /panel y /admin la página trae su propio <main class="main"> dentro de .app; aquí va un div. */
export function AppLayout() {
  return (
    <>
      <Header />
      <View main={false} />
    </>
  );
}

export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { role: current, comoMedico } = useSession();
  const { verificada, error } = useCuenta();
  const { pathname, search } = useLocation();
  const real = esAuthReal();
  const ok = hasRole(current, role);
  /* TODO(2FA admin): cuando exista el doble factor, /admin vuelve a pedir el inicio de sesión. [FALTA DATO] proveedor. */
  const adminBloqueado = real && role === "admin" && !adminSin2fa();
  const pedirSesion = real && verificada && !error && !ok && current === null && !adminBloqueado;
  useEffect(() => {
    if (ok) return;
    /* Administrador en modo médico que vuelve a /admin: sale del modo médico. */
    if (role === "admin" && comoMedico) return session.salirModoMedico();
    if (!real) session.ensureRole(role);
    else if (pedirSesion) openLogin({ role, dest: pathname + search });
  }, [ok, real, pedirSesion, role, pathname, search, comoMedico]);
  if (ok) return <>{children}</>;
  if (!real) return null;
  const estado: EstadoSinSesion = !verificada
    ? "verificando"
    : error
      ? "error"
      : current !== null
        ? "sin-permiso"
        : adminBloqueado
          ? "admin-no-disponible"
          : "sin-sesion";
  return <SinSesion role={role} estado={estado} destino={pathname + search} error={error} />;
}

type EstadoSinSesion = "verificando" | "sin-sesion" | "sin-permiso" | "error" | "admin-no-disponible";

/* Lo que se ve en /panel o /admin mientras se verifica la sesión real, sin sesión, sin el rol necesario o si no se pudo
   verificar. */
function SinSesion({ role, estado, destino, error }: { role: Role; estado: EstadoSinSesion; destino: string; error: string | null }) {
  const t = useT();
  const reintentar = () => {
    reiniciarVerificacion();
    void cargarSesion();
  };
  return (
    <div className="app">
      <main className="main page-enter" id="main">
        <div className="card" style={{ maxWidth: 480, margin: "48px auto", textAlign: "center" }} role="status" aria-live="polite">
          {estado === "verificando" ? (
            <p>{t("Verificando tu sesión…")}</p>
          ) : estado === "error" ? (
            <div role="alert">
              <p>
                <b>{t("No pudimos verificar tu sesión.")}</b> {t(error ?? "No pudimos conectar con el servidor.")}
              </p>
              <button className="btn btn-primary" type="button" style={{ marginTop: 12 }} onClick={reintentar}>
                {t("Reintentar")}
              </button>
            </div>
          ) : estado === "admin-no-disponible" ? (
            <p>{t(ADMIN_SIN_2FA)}</p>
          ) : estado === "sin-permiso" ? (
            <p>{t(AUTH_MENSAJES.sinPermiso)}</p>
          ) : (
            <>
              <p>{t(AUTH_MENSAJES.sinSesion)}</p>
              <button className="btn btn-primary" type="button" onClick={() => openLogin({ role, dest: destino })}>
                <Icon name="user" /> {t("Iniciar sesión")}
              </button>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
