/* Layouts:
   - PublicLayout: aviso de demo + encabezado + contenido (#view) + pie. Sitio, academia y webinars.
   - AppLayout: aviso de demo + encabezado + contenido, SIN pie. /panel/* y /admin/*.
   - RequireRole:
       VITE_AUTH_MODE=demo: comportamiento heredado del demo: entrar a /panel o /admin sin el rol inicia la sesión simulada.
       VITE_AUTH_MODE=supabase: espera a saber si hay sesión (GET /api/auth/yo); sin sesión abre el inicio de sesión con
       esta ruta como destino; con un rol que no alcanza (médico en /admin) muestra el aviso de permiso. */
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Outlet, useLocation } from "react-router";
import { AUTH_MENSAJES, type Role } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { openLogin } from "../../features/auth";
import { useT } from "../../i18n";
import { esAuthReal } from "../../lib/authMode";
import { useReveal } from "../../lib/motion";
import { useCuenta } from "../../state/cuenta";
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
  const current = useSession().role;
  const { verificada } = useCuenta();
  const { pathname, search } = useLocation();
  const real = esAuthReal();
  const ok = hasRole(current, role);
  const pedirSesion = real && verificada && !ok && current === null;
  useEffect(() => {
    if (ok) return;
    if (!real) session.ensureRole(role);
    else if (pedirSesion) openLogin({ role, dest: pathname + search });
  }, [ok, real, pedirSesion, role, pathname, search]);
  if (ok) return <>{children}</>;
  if (!real) return null;
  return <SinSesion role={role} estado={!verificada ? "verificando" : current === null ? "sin-sesion" : "sin-permiso"} destino={pathname + search} />;
}

/* Lo que se ve en /panel o /admin mientras se verifica la sesión real, sin sesión o sin el rol necesario. */
function SinSesion({ role, estado, destino }: { role: Role; estado: "verificando" | "sin-sesion" | "sin-permiso"; destino: string }) {
  const t = useT();
  return (
    <div className="app">
      <main className="main page-enter" id="main">
        <div className="card" style={{ maxWidth: 480, margin: "48px auto", textAlign: "center" }} role="status" aria-live="polite">
          {estado === "verificando" ? (
            <p>{t("Verificando tu sesión…")}</p>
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
