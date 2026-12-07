/* Formularios de la sesión real (VITE_AUTH_MODE=supabase). LoginModal decide cuál mostrar según el modo.
   - Sin valores escritos, sin crear cuenta (la API no tiene alta de cuentas: las cuentas vienen de la migración de
     WordPress o las da de alta el equipo).
   - Errores en una región role="alert" que siempre está en el DOM, para que el lector de pantalla los anuncie.
   - El mensaje de error es el de la API (genérico: no dice si la cuenta existe), traducido con t(). */
import { useState, type FormEvent } from "react";
import { EmailSchema, LoginBodySchema, type SesionInfo } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { ApiError } from "../../lib/api";
import { ADMIN_SIN_2FA, AVISO_ADMIN_PRUEBAS, adminSin2fa } from "../../lib/authMode";
import { iniciarSesion, mensajeDeError, recuperarPassword } from "./sesionReal";

const CORREO_Y_CLAVE = "Escribe un correo válido y tu contraseña.";
const CORREO_VALIDO = "Escribe un correo válido.";

const valor = (f: HTMLFormElement, name: string): string => {
  const v = new FormData(f).get(name);
  return typeof v === "string" ? v : "";
};

function Alerta({ id, msg }: { id: string; msg: string | null }) {
  const t = useT();
  return (
    <p id={id} role="alert" className="login-error" style={{ color: "var(--danger)", fontSize: 13.5, minHeight: "1.2em", margin: "0 0 12px" }}>
      {msg ? t(msg) : ""}
    </p>
  );
}

export function MvzLoginReal({
  onEntrar,
  onEquipo,
  inicial = "entrar",
}: {
  onEntrar: (info: SesionInfo) => void;
  onEquipo: () => void;
  inicial?: "entrar" | "recuperar";
}) {
  const t = useT();
  const [vista, setVista] = useState<"entrar" | "recuperar">(inicial);
  const [correo, setCorreo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cambiar = (v: "entrar" | "recuperar") => {
    setVista(v);
    setError(null);
    setAviso(null);
  };

  const entrar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    const datos = LoginBodySchema.safeParse({ email: valor(e.currentTarget, "email"), password: valor(e.currentTarget, "password") });
    if (!datos.success) return setError(CORREO_Y_CLAVE);
    setError(null);
    setEnviando(true);
    try {
      onEntrar(await iniciarSesion(datos.data));
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? CORREO_Y_CLAVE : mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  const recuperar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    const email = EmailSchema.safeParse(valor(e.currentTarget, "email"));
    if (!email.success) return setError(CORREO_VALIDO);
    setError(null);
    setAviso(null);
    setEnviando(true);
    try {
      setAviso(await recuperarPassword(email.data));
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? CORREO_VALIDO : mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  if (vista === "recuperar") {
    return (
      <form className="modal-b" onSubmit={recuperar} noValidate aria-label={t("Recuperar contraseña")}>
        <p style={{ fontSize: 14, margin: "0 0 14px" }}>{t("Escribe el correo de tu cuenta y te enviaremos instrucciones para restablecer tu contraseña.")}</p>
        <div className="form-row">
          <label className="l" htmlFor="rec-mail">
            {t("Correo")}
          </label>
          <input
            className="input"
            id="rec-mail"
            name="email"
            type="email"
            autoComplete="username"
            required
            maxLength={254}
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby="rec-error"
          />
        </div>
        <Alerta id="rec-error" msg={error} />
        <p role="status" aria-live="polite" style={{ fontSize: 13.5, margin: "0 0 12px" }}>
          {aviso ? t(aviso) : ""}
        </p>
        <button className="btn btn-primary btn-block" type="submit" disabled={enviando}>
          {t(enviando ? "Enviando…" : "Enviar instrucciones")}
        </button>
        <button className="link-team" type="button" onClick={() => cambiar("entrar")}>
          <Icon name="arrow-left" /> {t("Volver a iniciar sesión")}
        </button>
      </form>
    );
  }

  return (
    <form className="modal-b" onSubmit={entrar} noValidate aria-label={t("Iniciar sesión")}>
      <div className="form-row">
        <label className="l" htmlFor="in-mail">
          {t("Correo")}
        </label>
        <input
          className="input"
          id="in-mail"
          name="email"
          type="email"
          autoComplete="username"
          required
          maxLength={254}
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby="in-error"
        />
      </div>
      <div className="form-row">
        <label className="l" htmlFor="in-pass">
          {t("Contraseña")}
        </label>
        <input
          className="input"
          id="in-pass"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby="in-error"
        />
      </div>
      <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "-6px 0 14px" }}>{t("Si ya tenías cuenta en el sitio actual, entra con la misma contraseña.")}</p>
      <Alerta id="in-error" msg={error} />
      <button className="btn btn-primary btn-block" type="submit" disabled={enviando}>
        {t(enviando ? "Entrando…" : "Iniciar sesión")}
      </button>
      <button className="link-team" type="button" onClick={() => cambiar("recuperar")}>
        <Icon name="lock" /> {t("¿Olvidaste tu contraseña?")}
      </button>
      <button className="link-team" type="button" onClick={onEquipo}>
        <Icon name="shield-check" /> {t("Soy del equipo Kirón: entrar al administrador")}
      </button>
    </form>
  );
}

/* Acceso del equipo con sesión real.
   - Normal: la API responde 401 a las cuentas admin hasta tener doble factor (decisión del 04/12/2026); aquí solo se avisa.
   - Solo pruebas (VITE_ADMIN_SIN_2FA=si con ADMIN_SIN_2FA=si en la API, decisión del 07/12/2026): formulario de correo y
     contraseña con un aviso visible de que no hay doble factor.
   TODO(2FA admin): [FALTA DATO] proveedor (Supabase MFA TOTP es la opción natural, ADR-008); obligatorio antes del
   servidor de Grupo Garvo. */
export function AdminLoginReal({ onEntrar, onVolver }: { onEntrar: (info: SesionInfo) => void; onVolver: () => void }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const volver = (
    <button className="link-team" type="button" onClick={onVolver}>
      <Icon name="arrow-left" /> {t("Volver al acceso de médicos")}
    </button>
  );

  if (!adminSin2fa()) {
    return (
      <div className="modal-b">
        <div className="notice warn" role="status">
          <Icon name="shield-check" />
          <span>{t(ADMIN_SIN_2FA)}</span>
        </div>
        {volver}
      </div>
    );
  }

  const entrar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    const datos = LoginBodySchema.safeParse({ email: valor(e.currentTarget, "email"), password: valor(e.currentTarget, "password") });
    if (!datos.success) return setError(CORREO_Y_CLAVE);
    setError(null);
    setEnviando(true);
    try {
      onEntrar(await iniciarSesion(datos.data));
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? CORREO_Y_CLAVE : mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="modal-b" onSubmit={entrar} noValidate aria-label={t("Acceso del equipo")}>
      <div className="notice warn" role="note" style={{ marginBottom: 14 }}>
        <Icon name="shield-check" />
        <span>{t(AVISO_ADMIN_PRUEBAS)}</span>
      </div>
      <div className="form-row">
        <label className="l" htmlFor="adm-mail">
          {t("Correo")}
        </label>
        <input className="input" id="adm-mail" name="email" type="email" autoComplete="username" required maxLength={254} aria-invalid={error ? true : undefined} aria-describedby="adm-error" />
      </div>
      <div className="form-row">
        <label className="l" htmlFor="adm-pass">
          {t("Contraseña")}
        </label>
        <input className="input" id="adm-pass" name="password" type="password" autoComplete="current-password" required aria-invalid={error ? true : undefined} aria-describedby="adm-error" />
      </div>
      <Alerta id="adm-error" msg={error} />
      <button className="btn btn-primary btn-block" type="submit" disabled={enviando}>
        {t(enviando ? "Entrando…" : "Iniciar sesión")}
      </button>
      {volver}
    </form>
  );
}
