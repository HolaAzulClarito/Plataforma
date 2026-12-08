/* /restablecer?token_hash=…&type=recovery: fijar la contraseña nueva desde el correo de recuperación (sesión real).
   POST /api/auth/restablecer RestablecerBody -> 200 { mensaje } | 400 enlace inválido o contraseña | 429 | 503.
   - El token se toma de la URL una sola vez y se quita de la barra de direcciones (no queda en el historial ni se comparte
     al copiar la URL). Es de un solo uso: la API lo canjea al guardar.
   - La contraseña se valida con PasswordNuevaSchema antes de enviar: así un error de política no gasta el enlace.
   - Al terminar no se inicia sesión: la API cerró todas las sesiones de la cuenta y la persona entra con la nueva. */
import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { AUTH_MENSAJES, PasswordNuevaSchema, TokenRecuperacionSchema } from "@kiron/shared";
import { Icon, PageHead } from "../../components";
import { useT } from "../../i18n";
import { ApiError } from "../../lib/api";
import { esAuthReal } from "../../lib/authMode";
import { openLogin } from "./LoginModal";
import { NO_COINCIDEN } from "./LoginReal";
import { mensajeDeError, restablecerPassword } from "./sesionReal";

export { NO_COINCIDEN };
export const RESTABLECER_SOLO_REAL = "Restablecer la contraseña solo está disponible con el inicio de sesión real.";

/* Errores que significan "este enlace ya no sirve": hay que pedir otro. */
const PIDE_OTRO: readonly string[] = [AUTH_MENSAJES.enlaceInvalido, AUTH_MENSAJES.passwordRechazada];

const tokenDe = (search: string): string | null => {
  const p = new URLSearchParams(search);
  if (p.get("type") !== null && p.get("type") !== "recovery") return null;
  const r = TokenRecuperacionSchema.safeParse(p.get("token_hash"));
  return r.success ? r.data : null;
};

type Estado = { tipo: "formulario" } | { tipo: "listo"; mensaje: string } | { tipo: "enlace"; mensaje: string };

export function RestablecerPage() {
  const t = useT();
  const { search } = useLocation();
  const navigate = useNavigate();
  /* Se lee una sola vez: después se quita de la URL. */
  const [token] = useState(() => tokenDe(search));
  const [estado, setEstado] = useState<Estado>(() => (token ? { tipo: "formulario" } : { tipo: "enlace", mensaje: AUTH_MENSAJES.enlaceInvalido }));
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(search).has("token_hash")) navigate("/restablecer", { replace: true });
  }, [search, navigate]);

  const guardar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando || !token) return;
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password") ?? "");
    const confirmar = String(f.get("confirmar") ?? "");
    const p = PasswordNuevaSchema.safeParse(password);
    if (!p.success) return setError(AUTH_MENSAJES.passwordPolitica);
    if (password !== confirmar) return setError(NO_COINCIDEN);
    setError(null);
    setEnviando(true);
    try {
      setEstado({ tipo: "listo", mensaje: await restablecerPassword({ token, password: p.data }) });
    } catch (err) {
      const msg = mensajeDeError(err);
      if (err instanceof ApiError && PIDE_OTRO.includes(msg)) setEstado({ tipo: "enlace", mensaje: msg });
      else setError(err instanceof ApiError && err.status === 400 ? AUTH_MENSAJES.passwordPolitica : msg);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <PageHead eyebrow="Tu cuenta de médico" title="Restablecer contraseña" />
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap" style={{ maxWidth: 460 }}>
          {!esAuthReal() ? (
            <div className="notice warn" role="status">
              <Icon name="info" />
              <span>{t(RESTABLECER_SOLO_REAL)}</span>
            </div>
          ) : estado.tipo === "listo" ? (
            <div role="status">
              <div className="notice" style={{ marginBottom: 16 }}>
                <Icon name="circle-check" />
                <span>{t(estado.mensaje)}</span>
              </div>
              <button className="btn btn-primary btn-block" type="button" onClick={() => openLogin({ dest: "/panel" })}>
                {t("Iniciar sesión")}
              </button>
            </div>
          ) : estado.tipo === "enlace" ? (
            <div role="alert">
              <div className="notice warn" style={{ marginBottom: 16 }}>
                <Icon name="info" />
                <span>{t(estado.mensaje)}</span>
              </div>
              <button className="btn btn-primary btn-block" type="button" onClick={() => openLogin({ recuperar: true, stay: true })}>
                {t("Pedir un enlace nuevo")}
              </button>
            </div>
          ) : (
            <form onSubmit={guardar} noValidate aria-label={t("Restablecer contraseña")}>
              <div className="form-row">
                <label className="l" htmlFor="rp-pass">
                  {t("Contraseña nueva")}
                </label>
                <input
                  className="input"
                  id="rp-pass"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  aria-invalid={error ? true : undefined}
                  aria-describedby="rp-ayuda rp-error"
                />
              </div>
              <div className="form-row">
                <label className="l" htmlFor="rp-conf">
                  {t("Confirma la contraseña nueva")}
                </label>
                <input
                  className="input"
                  id="rp-conf"
                  name="confirmar"
                  type="password"
                  autoComplete="new-password"
                  required
                  aria-invalid={error ? true : undefined}
                  aria-describedby="rp-error"
                />
              </div>
              <p id="rp-ayuda" style={{ fontSize: 12.5, color: "var(--muted)", margin: "-6px 0 14px" }}>
                {t("Entre 8 y 72 caracteres. Al guardarla se cierran tus sesiones abiertas en otros dispositivos.")}
              </p>
              <p id="rp-error" role="alert" style={{ color: "var(--danger)", fontSize: 13.5, minHeight: "1.2em", margin: "0 0 12px" }}>
                {error ? t(error) : ""}
              </p>
              <button className="btn btn-primary btn-block" type="submit" disabled={enviando}>
                {t(enviando ? "Guardando…" : "Guardar contraseña")}
              </button>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
