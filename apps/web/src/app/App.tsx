/* Raíz de la app: router, i18n, efectos de ruta, Lenis y piezas globales (modal, toast, asistente). */
import { lazy, Suspense } from "react";
import { BrowserRouter } from "react-router";
import { ModalHost } from "../components/Modal";
import { ConfirmHost } from "../components/Confirmar";
import { ToastHost } from "../components/Toast";
import { ModoAuthAviso, SesionRealBoot } from "../features/auth";
import { I18nProvider, useT } from "../i18n";
import { useLenis } from "../lib/motion";
import { RouteEffects } from "./RouteEffects";
import { AppRoutes } from "./routes";

/* Carga diferida del asistente para mantener ligero el bundle inicial del sitio. */
const Chatbot = lazy(() => import("../features/chatbot").then((m) => ({ default: m.Chatbot })));

function SkipLink() {
  const t = useT();
  return (
    <a className="sr skip" href="#view">
      {t("Saltar al contenido")}
    </a>
  );
}

/* Todo lo que va dentro del router. Los tests lo montan con <MemoryRouter>. */
export function AppShell() {
  useLenis();
  return (
    <I18nProvider>
      <SkipLink />
      <ModoAuthAviso />
      <RouteEffects />
      <SesionRealBoot />
      <AppRoutes />
      <ModalHost />
      <ConfirmHost />
      <ToastHost />
      <Suspense fallback={null}>
        <Chatbot />
      </Suspense>
    </I18nProvider>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
