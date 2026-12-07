/* /confirmar?token_hash=…&type=email: activar la cuenta nueva desde el correo de alta (sesión real).
   POST /api/auth/confirmar ConfirmarBody -> 200 SesionInfo (+ cookies) | 400 enlace inválido | 429 | 503.
   - El token se toma de la URL una sola vez y se quita de la barra de direcciones.
   - Se activa con un botón, no al cargar: los revisores de enlaces de algunos correos abren la página por su cuenta y
     gastarían el token (es de un solo uso).
   - Al activar, la API abre la sesión: se va al panel, o a Mi perfil si falta completarlo. */
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { AUTH_MENSAJES, TokenRecuperacionSchema } from "@kiron/shared";
import { Icon, PageHead } from "../../components";
import { useT } from "../../i18n";
import { ApiError } from "../../lib/api";
import { esAuthReal } from "../../lib/authMode";
import { toast } from "../../state/toasts";
import { openLogin } from "./LoginModal";
import { confirmarCuenta, mensajeDeError } from "./sesionReal";

export const CONFIRMAR_SOLO_REAL = "Activar la cuenta solo está disponible con el inicio de sesión real.";

/* Tipos de enlace de alta que manda Supabase ("signup" es el nombre anterior de "email"). */
const TIPOS = new Set(["email", "signup"]);

const tokenDe = (search: string): string | null => {
  const p = new URLSearchParams(search);
  const tipo = p.get("type");
  if (tipo !== null && !TIPOS.has(tipo)) return null;
  const r = TokenRecuperacionSchema.safeParse(p.get("token_hash"));
  return r.success ? r.data : null;
};

export function ConfirmarPage() {
  const t = useT();
  const { search } = useLocation();
  const navigate = useNavigate();
  /* Se lee una sola vez: después se quita de la URL. */
  const [token] = useState(() => tokenDe(search));
  const [error, setError] = useState<string | null>(() => (token ? null : AUTH_MENSAJES.confirmacionInvalida));
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(search).has("token_hash")) navigate("/confirmar", { replace: true });
  }, [search, navigate]);

  const activar = async () => {
    if (enviando || !token) return;
    setEnviando(true);
    try {
      const info = await confirmarCuenta(token);
      toast("Cuenta activada");
      navigate(info.perfilCompleto ? "/panel" : "/panel/perfil", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? AUTH_MENSAJES.confirmacionInvalida : mensajeDeError(err));
      setEnviando(false);
    }
  };

  const enlaceVencido = error === AUTH_MENSAJES.confirmacionInvalida;

  return (
    <>
      <PageHead eyebrow="Tu cuenta de médico" title="Activar cuenta" />
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap" style={{ maxWidth: 460 }}>
          {!esAuthReal() ? (
            <div className="notice warn" role="status">
              <Icon name="info" />
              <span>{t(CONFIRMAR_SOLO_REAL)}</span>
            </div>
          ) : enlaceVencido ? (
            <div role="alert">
              <div className="notice warn" style={{ marginBottom: 16 }}>
                <Icon name="info" />
                <span>{t(AUTH_MENSAJES.confirmacionInvalida)}</span>
              </div>
              <button className="btn btn-primary btn-block" type="button" onClick={() => openLogin({ dest: "/panel" })}>
                {t("Iniciar sesión")}
              </button>
              <button className="btn btn-ghost btn-block" type="button" style={{ marginTop: 10 }} onClick={() => openLogin({ signup: true, stay: true })}>
                {t("Crear cuenta")}
              </button>
            </div>
          ) : (
            <div>
              <p style={{ fontSize: 15, margin: "0 0 16px" }}>{t("Confirma tu correo para activar tu cuenta y entrar a tu panel.")}</p>
              <p role="alert" style={{ color: "var(--danger)", fontSize: 13.5, minHeight: "1.2em", margin: "0 0 12px" }}>
                {error ? t(error) : ""}
              </p>
              <button className="btn btn-primary btn-block" type="button" onClick={activar} disabled={enviando}>
                <Icon name="circle-check" /> {t(enviando ? "Activando…" : "Activar mi cuenta")}
              </button>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
