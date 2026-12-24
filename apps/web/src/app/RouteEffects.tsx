/* Efectos globales por cambio de ruta: título del documento, scroll al inicio, cierre del modal y puente del
   navigate del router hacia el store de sesión. */
import { useEffect, useLayoutEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { useT } from "../i18n";
import { scrollToTop } from "../lib/motion";
import { closeModal } from "../state/modal";
import { cerrarConfirmacion } from "../components/Confirmar";
import { avisarRuta, setNavigator } from "../state/session";

const TITLES: Record<string, string> = {
  productos: "Productos",
  producto: "Producto",
  academia: "Academia",
  panel: "Mi panel",
  admin: "Administrador",
  representantes: "Representantes",
  webinar: "Webinar",
  farmacovigilancia: "Farmacovigilancia",
  verificar: "Verificar certificado",
  legal: "Legal",
  restablecer: "Restablecer contraseña",
  confirmar: "Activar cuenta",
};

/* Título: "<Sección> · Laboratorios Kirón", o "Laboratorios Kirón" en el inicio y en rutas sin sección. Sección en español. */
export const TITULO_SITIO = "Laboratorios Kirón";
export function titleFor(pathname: string): string {
  const seg = pathname.split("/").filter(Boolean)[0];
  const seccion = seg ? TITLES[seg] : undefined;
  return seccion ? `${seccion} · ${TITULO_SITIO}` : TITULO_SITIO;
}

export function RouteEffects() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const t = useT();

  useLayoutEffect(() => {
    setNavigator((to) => navigate(to));
    return () => setNavigator(null);
  }, [navigate]);

  /* Ruta ya pintada: completa una salida en curso (session.signOut) en cuanto se deja /panel o /admin. */
  useLayoutEffect(() => {
    avisarRuta(pathname);
  }, [pathname]);

  useEffect(() => {
    const [section, ...rest] = titleFor(pathname).split(" · ");
    document.title = [t(section ?? ""), ...rest].join(" · ");
  }, [pathname, t]);

  /* Al cambiar de página: cierra el modal y sube al inicio (salvo que la URL pida una sección con ?sec=). */
  useEffect(() => {
    closeModal();
    cerrarConfirmacion();
    if (!new URLSearchParams(search).get("sec")) scrollToTop();
  }, [pathname, search]);

  return null;
}
