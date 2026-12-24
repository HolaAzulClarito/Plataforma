/* Confirmación de nombre en el primer acceso (K-11).
   Se muestra automáticamente cuando la API indica confirmarNombre: true (cuentas dadas de alta desde el administrador
   o por importación automática K-09). El usuario puede corregir o confirmar su nombre completo una sola vez; al guardar
   queda bloqueado para constancias (K-33). */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ConfirmarNombreBodySchema, NOMBRE_MAX } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { ApiError } from "../../lib/api";
import { bloquearScroll } from "../../lib/motion";
import { toast } from "../../state/toasts";
import { cargarSesion, cerrarSesion, confirmarNombrePerfil, mensajeDeError } from "./sesionReal";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const FALTA_NOMBRE = "Escribe tu nombre completo.";

export function ConfirmarNombreModal({ nombreInicial }: { nombreInicial: string }) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const [nombre, setNombre] = useState(nombreInicial);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    setNombre(nombreInicial);
  }, [nombreInicial]);

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const liberar = bloquearScroll();
    const box = boxRef.current;
    box?.querySelector<HTMLElement>("input")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !box) return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest("[hidden]"));
      if (!items.length) return;
      const a = items[0]!;
      const z = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      liberar();
      if (trigger && document.contains(trigger)) trigger.focus();
    };
  }, []);

  const confirmar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    const parsed = ConfirmarNombreBodySchema.safeParse({ nombre });
    if (!parsed.success) return setError(FALTA_NOMBRE);
    setError(null);
    setEnviando(true);
    try {
      await confirmarNombrePerfil(parsed.data.nombre);
      toast("Nombre confirmado. Así aparecerá en tus constancias.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        void cargarSesion();
        setError(mensajeDeError(err));
      } else if (err instanceof ApiError && err.status === 400) {
        setError(FALTA_NOMBRE);
      } else {
        setError(mensajeDeError(err));
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="modal-bg open" style={{ zIndex: 95 }}>
      <div
        ref={boxRef}
        className="modal sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmar-nombre-title"
        data-lenis-prevent=""
      >
        <div className="modal-h">
          <h3 id="confirmar-nombre-title">{t("Confirma tu nombre")}</h3>
        </div>
        <form className="modal-b" onSubmit={confirmar} noValidate aria-label={t("Confirma tu nombre")}>
          <div className="notice" style={{ marginBottom: 18 }}>
            <Icon name="award" />
            <span>
              {t(
                "Verifica que tu nombre esté escrito correctamente. Así aparecerá en tus constancias y certificados; después de confirmarlo ya no podrás editarlo.",
              )}
            </span>
          </div>
          <div className="form-row">
            <label className="l" htmlFor="cn-nombre">
              {t("Nombre completo")}
            </label>
            <input
              className="input"
              id="cn-nombre"
              name="nombre"
              autoComplete="name"
              maxLength={NOMBRE_MAX}
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby="cn-ayuda cn-error"
            />
            <small id="cn-ayuda" style={{ color: "var(--muted)", fontSize: 12.5 }}>
              {t("Revisa acentos, mayúsculas y apellidos antes de confirmar.")}
            </small>
          </div>
          <p id="cn-error" role="alert" style={{ color: "var(--danger)", fontSize: 13.5, minHeight: "1.2em", margin: "0 0 12px" }}>
            {error ? t(error) : ""}
          </p>
          <button className="btn btn-primary btn-block" type="submit" disabled={enviando}>
            <Icon name="check" /> {t(enviando ? "Confirmando…" : "Confirmar mi nombre")}
          </button>
          <button className="link-team" type="button" onClick={() => void cerrarSesion()} disabled={enviando}>
            <Icon name="log-out" /> {t("Cerrar sesión")}
          </button>
        </form>
      </div>
    </div>
  );
}
