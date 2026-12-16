/* Marco del administrador (adminShell() del demo): barra lateral con contadores, "Ver sitio" y "Salir". */
import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { DEMO_ADMIN, type Dashboard } from "@kiron/shared";
import { Icon, type IconName } from "../../components/Icon";
import { useT } from "../../i18n";
import { esAuthReal } from "../../lib/authMode";
import { cx } from "../../lib/cx";
import { iniciales, useCuenta } from "../../state/cuenta";
import { session } from "../../state/session";
import { confirmarCerrarSesion } from "../auth/salir";
import { useAdminApi } from "./common";
import { useEtiquetasTablas } from "./tablasMovil";

export type AdminSection = "" | "medicos" | "webinars" | "club" | "academia" | "constancias" | "productos" | "representantes" | "banners" | "farmacovigilancia" | "paginas";

const LINKS: Array<[AdminSection, IconName, string, string?]> = [
  ["", "chart-column", "Tablero"],
  ["medicos", "users", "Usuarios"],
  ["webinars", "video", "Webinars"],
  ["club", "gift", "Club MVZ"],
  ["academia", "graduation-cap", "Academia"],
  ["constancias", "award", "Constancias"],
  ["productos", "package", "Productos"],
  ["representantes", "map-pin", "Representantes"],
  ["banners", "layers", "Banners", "hide-m"],
  ["farmacovigilancia", "shield-check", "Farmacovigilancia", "hide-m"],
];
/* Páginas salió del menú (16/12/2026); la ruta /admin/paginas sigue respondiendo. */

/* Contadores de pendientes (cédulas e inscripciones). Comparte la lectura del tablero. */
export function useAdminCounts() {
  const { data } = useAdminApi<Dashboard>("/admin/tablero");
  return { cedulas: data?.cedulasPendientes ?? 0, inscripciones: data?.inscripcionesPendientes ?? 0 };
}

export function AdminShell({ section, children }: { section: AdminSection; children: ReactNode }) {
  const t = useT();
  const cuenta = useCuenta();
  /* Con sesión real: la cuenta de la sesión y sin afirmar un doble factor que todavía no existe (TODO(2FA admin)).
     En demo: el administrador de ejemplo. El nombre de una persona nunca pasa por t(). */
  const real = esAuthReal();
  const quien = real ? { nombre: cuenta.nombre ?? t("Administrador"), iniciales: iniciales(cuenta.nombre) ?? "AD" } : { nombre: DEMO_ADMIN.name, iniciales: DEMO_ADMIN.initials };
  const mainRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  useEtiquetasTablas(mainRef);
  /* En móvil el menú es una barra inferior con desplazamiento: deja a la vista la sección activa. */
  useEffect(() => {
    const nav = navRef.current;
    const on = nav?.querySelector<HTMLElement>("a.on");
    if (!nav || !on || !window.matchMedia?.("(max-width: 820px)").matches) return;
    nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  }, [section]);
  return (
    <div className="app adm">
      <nav className="side" aria-label={t("Administrador")} ref={navRef}>
        <div className="who">
          <span className="avatar" style={{ background: "var(--pp-red)", color: "var(--ink)" }} aria-hidden="true">
            {quien.iniciales}
          </span>
          <div>
            <b>{quien.nombre}</b>
            {real ? null : (
              <small>
                <Icon name="shield-check" /> {t("Doble factor activo")}
              </small>
            )}
          </div>
        </div>
        {/* Sin contador en Usuarios (15/12/2026): las cédulas por verificar eran del demo. */}
        {LINKS.map(([s, ic, label, cls]) => (
          <Link key={s || "tablero"} className={cx(section === s && "on", cls)} to={s ? `/admin/${s}` : "/admin"} aria-current={section === s ? "page" : undefined}>
            <Icon name={ic} />
            <span>{t(label)}</span>
          </Link>
        ))}
        <div className="bottom hide-m">
          {/* El administrador también usa la plataforma como médico (16/12/2026): se inscribe, hace el examen y descarga sus
              constancias para probar sus cambios. Con sesión real es su propia cuenta; en demo, el médico de ejemplo. */}
          <button type="button" className="side-btn" onClick={() => session.verComoMedico()}>
            <Icon name="user" />
            <span>{t("Panel de usuario")}</span>
          </button>
          <Link to="/">
            <Icon name="globe" />
            <span>{t("Ver sitio")}</span>
          </Link>
          <button type="button" className="side-btn" onClick={() => confirmarCerrarSesion()}>
            <Icon name="log-out" />
            <span>{t("Salir")}</span>
          </button>
        </div>
      </nav>
      <main className="main" id="admin-main" ref={mainRef}>
        {children}
      </main>
    </div>
  );
}

/* Encabezado de sección (.main-head). */
export function MainHead({ title, sub, actions, translateTitle = true }: { title: string; sub?: string; actions?: ReactNode; translateTitle?: boolean }) {
  const t = useT();
  return (
    <div className="main-head">
      <div>
        <h1>{translateTitle ? t(title) : title}</h1>
        {sub ? <p>{t(sub)}</p> : null}
      </div>
      {actions}
    </div>
  );
}
