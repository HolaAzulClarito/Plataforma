/* Aviso de configuración: compara el modo de inicio de sesión de la web (VITE_AUTH_MODE, fijado al compilar) con el de
   la API (GET /api/health -> auth). Si no coinciden, el inicio de sesión no puede funcionar:
   - web demo + API supabase: el "inicio de sesión" de la web solo cambia un rol local; la API lo ignora y responde 401.
   - web supabase + API demo: /api/auth/* no existe (404) y nadie puede entrar.
   Antes esto fallaba en silencio (la web mostraba datos de ejemplo o un error genérico). Ahora se dice en pantalla.
   Si /api/health no responde, no muestra nada: las pantallas que usan la API ya muestran su propio error. */
import { useEffect, useState } from "react";
import type { HealthResponse } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { apiGet } from "../../lib/api";
import { authMode, type AuthMode } from "../../lib/authMode";

export const AVISO_WEB_DEMO =
  "Configuración inconsistente: esta web está compilada en modo demo y la API usa la sesión real. El inicio de sesión de esta página es simulado y no da acceso a ninguna cuenta. Compila la web con VITE_AUTH_MODE=supabase.";
export const AVISO_API_DEMO =
  "Configuración inconsistente: esta web usa la sesión real, pero la API está en modo demo. Nadie puede iniciar sesión hasta que la API use AUTH_MODE=supabase.";

export function ModoAuthAviso() {
  const t = useT();
  const [api, setApi] = useState<AuthMode | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    apiGet<HealthResponse>("/api/health", ctrl.signal)
      .then((h) => setApi(h?.auth === "supabase" || h?.auth === "demo" ? h.auth : null))
      .catch(() => {});
    return () => ctrl.abort();
  }, []);
  const web = authMode();
  if (!api || api === web) return null;
  return (
    <div className="notice warn" role="alert" style={{ borderRadius: 0, margin: 0, justifyContent: "center" }}>
      <Icon name="triangle-alert" />
      <span>{t(web === "demo" ? AVISO_WEB_DEMO : AVISO_API_DEMO)}</span>
    </div>
  );
}
