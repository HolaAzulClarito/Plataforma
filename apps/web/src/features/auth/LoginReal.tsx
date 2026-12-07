/* Formularios de la sesión real (VITE_AUTH_MODE=supabase). LoginModal decide cuál mostrar según el modo.
   - Sin valores escritos. Pestañas Entrar y Crear cuenta (POST /api/auth/registro): la cuenta nueva se activa desde el
     correo (/confirmar). Las cuentas de WordPress no se registran de nuevo: entran con su contraseña de siempre.
   - Errores en una región role="alert" que siempre está en el DOM, para que el lector de pantalla los anuncie.
   - El mensaje de error es el de la API (genérico: no dice si la cuenta existe), traducido con t(). */
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { AUTH_MENSAJES, EmailSchema, LoginBodySchema, NIVELES_ELEGIBLES, NOMBRE_MAX, RegistroBodySchema, type SesionInfo } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { ApiError } from "../../lib/api";
import { ADMIN_SIN_2FA, AVISO_ADMIN_PRUEBAS, adminSin2fa } from "../../lib/authMode";
import { closeModal } from "../../state/modal";
import { ETIQUETA_NIVEL } from "./niveles";
import { iniciarSesion, mensajeDeError, recuperarPassword, registrarCuenta } from "./sesionReal";

const CORREO_Y_CLAVE = "Escribe un correo válido y tu contraseña.";
const CORREO_VALIDO = "Escribe un correo válido.";
export const NO_COINCIDEN = "Las contraseñas no coinciden.";
export const FALTA_PRIVACIDAD = "Para crear tu cuenta debes aceptar el aviso de privacidad.";
const FALTA_NOMBRE = "Escribe tu nombre completo.";
const FALTA_NIVEL = "Elige tu nivel académico.";
const DATOS_REGISTRO = "Revisa los datos del formulario.";

/* Primer campo con error del registro -> mensaje para la persona. */
const MENSAJE_CAMPO: Readonly<Record<string, string>> = {
  nombre: FALTA_NOMBRE,
  email: CORREO_VALIDO,
  password: AUTH_MENSAJES.passwordPolitica,
  cedula: AUTH_MENSAJES.cedulaInvalida,
  nivel: FALTA_NIVEL,
  aceptaPrivacidad: FALTA_PRIVACIDAD,
};

type Vista = "entrar" | "registro" | "recuperar";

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
  inicial?: Vista;
}) {
  const t = useT();
  const [vista, setVista] = useState<Vista>(inicial);
  const [correo, setCorreo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cambiar = (v: Vista) => {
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

  const pestanas = (
    <div className="seg" style={{ marginBottom: 18 }} role="tablist">
      <button type="button" role="tab" aria-selected={vista === "entrar"} className={vista === "entrar" ? "on" : ""} onClick={() => cambiar("entrar")}>
        {t("Entrar")}
      </button>
      <button type="button" role="tab" aria-selected={vista === "registro"} className={vista === "registro" ? "on" : ""} onClick={() => cambiar("registro")}>
        {t("Crear cuenta")}
      </button>
    </div>
  );

  if (vista === "registro") {
    return (
      <div className="modal-b">
        {pestanas}
        <RegistroReal correo={correo} setCorreo={setCorreo} onEntrar={() => cambiar("entrar")} />
      </div>
    );
  }

  return (
    <form className="modal-b" onSubmit={entrar} noValidate aria-label={t("Iniciar sesión")}>
      {pestanas}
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

/* Crear cuenta (sesión real). Mismos datos que Mi perfil más correo y contraseña; el aviso de privacidad es obligatorio.
   Se valida con RegistroBodySchema antes de enviar. La respuesta es siempre la misma (no dice si el correo ya existía):
   al terminar se muestra el aviso de revisar el correo en lugar del formulario. */
function RegistroReal({ correo, setCorreo, onEntrar }: { correo: string; setCorreo: (v: string) => void; onEntrar: () => void }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const crear = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    const f = e.currentTarget;
    const password = valor(f, "password");
    const cuerpo = {
      nombre: valor(f, "nombre"),
      email: valor(f, "email"),
      password,
      cedula: valor(f, "cedula") || null,
      nivel: valor(f, "nivel"),
      aceptaPrivacidad: new FormData(f).get("privacidad") === "si",
    };
    const datos = RegistroBodySchema.safeParse(cuerpo);
    if (!datos.success) {
      const campo = String(datos.error.issues[0]?.path[0] ?? "");
      return setError(MENSAJE_CAMPO[campo] ?? DATOS_REGISTRO);
    }
    if (password !== valor(f, "confirmar")) return setError(NO_COINCIDEN);
    setError(null);
    setEnviando(true);
    try {
      /* Se manda el cuerpo sin transformar: la API aplica el mismo esquema. */
      setListo(await registrarCuenta({ ...cuerpo, nivel: datos.data.nivel, aceptaPrivacidad: true }));
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? (err.message === AUTH_MENSAJES.passwordPolitica ? err.message : DATOS_REGISTRO) : mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  if (listo) {
    return (
      <div role="status">
        <div className="notice" style={{ marginBottom: 16 }}>
          <Icon name="circle-check" />
          <span>{t(listo)}</span>
        </div>
        <button className="btn btn-primary btn-block" type="button" onClick={onEntrar}>
          {t("Volver a iniciar sesión")}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={crear} noValidate aria-label={t("Crear cuenta")}>
      <div className="form-row">
        <label className="l" htmlFor="up-name">
          {t("Nombre completo")}
        </label>
        <input className="input" id="up-name" name="nombre" autoComplete="name" required maxLength={NOMBRE_MAX} aria-describedby="up-error" />
      </div>
      <div className="form-row">
        <label className="l" htmlFor="up-mail">
          {t("Correo")}
        </label>
        <input
          className="input"
          id="up-mail"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          aria-describedby="up-error"
        />
      </div>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="up-pass">
            {t("Contraseña")}
          </label>
          <input className="input" id="up-pass" name="password" type="password" autoComplete="new-password" required aria-describedby="up-ayuda up-error" />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="up-conf">
            {t("Confirma la contraseña")}
          </label>
          <input className="input" id="up-conf" name="confirmar" type="password" autoComplete="new-password" required aria-describedby="up-error" />
        </div>
      </div>
      <p id="up-ayuda" style={{ fontSize: 12.5, color: "var(--muted)", margin: "-6px 0 14px" }}>
        {t("Entre 8 y 72 caracteres.")}
      </p>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="up-ced">
            {t("Cédula profesional")}
          </label>
          <input className="input" id="up-ced" name="cedula" inputMode="numeric" autoComplete="off" maxLength={40} aria-describedby="up-ced-ayuda up-error" />
          <small id="up-ced-ayuda" style={{ color: "var(--muted)", fontSize: 12.5 }}>
            {t("Opcional. Solo dígitos, hasta 8.")}
          </small>
        </div>
        <div className="form-row">
          <label className="l" htmlFor="up-lvl">
            {t("Nivel académico")}
          </label>
          <select className="select" id="up-lvl" name="nivel" defaultValue="" required aria-describedby="up-error">
            <option value="" disabled>
              {t("Selecciona una opción")}
            </option>
            {NIVELES_ELEGIBLES.map((n) => (
              <option key={n} value={n}>
                {t(ETIQUETA_NIVEL[n])}
              </option>
            ))}
          </select>
        </div>
      </div>
      {/* TODO(LFPDPPP): [FALTA DATO] texto definitivo del aviso de privacidad de Kirón. */}
      <label className="check">
        <input type="checkbox" name="privacidad" value="si" required aria-describedby="up-error" /> {t("Acepto el")}{" "}
        <Link to="/legal/privacidad" onClick={closeModal}>
          {t("aviso de privacidad")}
        </Link>
        .
      </label>
      <Alerta id="up-error" msg={error} />
      <button className="btn btn-accent btn-block" type="submit" disabled={enviando}>
        {t(enviando ? "Creando cuenta…" : "Crear cuenta")}
      </button>
      <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "12px 0 0" }}>{t("Si ya tenías cuenta en el sitio actual, no la crees de nuevo: entra con la misma contraseña.")}</p>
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
