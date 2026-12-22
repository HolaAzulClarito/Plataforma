/* /panel/perfil: completar o actualizar el perfil del médico (solo VITE_AUTH_MODE=supabase).
   GET   /api/me/perfil -> PerfilVista: precarga nombre, cédula, siglas y teléfono.
   PATCH /api/me/perfil PerfilBody -> 200 SesionInfo | 400 { campos: [...] }.
   - Nombre: obligatorio si el perfil no lo tiene (sin nombre no se descarga la constancia). Se captura una sola vez
     (K-33): con nombre registrado el campo queda bloqueado y se pide el cambio por WhatsApp al administrador.
   - Cédula: opcional (puede estar en trámite); solo dígitos, hasta 8 (CedulaSchema normaliza espacios y guiones).
   - Profesión: siglas en texto libre (MVZ, PMVZ…), opcional.
   - Teléfono: opcional; 10 dígitos o con lada internacional hasta 15 (TelefonoSchema quita espacios y guiones).
   - Sin foto de perfil (se quitó el 22/12/2026): el avatar lleva las iniciales.
   - Con nombre y teléfono el registro queda completo y la primera vez suma los puntos del Club (K-38). */
import { useEffect, useState, type FormEvent } from "react";
import { AUTH_MENSAJES, NOMBRE_MAX, PerfilBodySchema, SIGLAS_MAX, type PerfilVista } from "@kiron/shared";
import { Link } from "react-router";
import { mailCambioNombre, waCambioNombre } from "../../app/links";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { ApiError, errorField } from "../../lib/api";
import { useCuenta } from "../../state/cuenta";
import { navigate } from "../../state/session";
import { toast } from "../../state/toasts";
import { completarPerfil, leerPerfil, mensajeDeError } from "../auth/sesionReal";

const FALTA_NOMBRE = "Escribe tu nombre completo.";
const DATOS_INVALIDOS = "Revisa los datos del formulario.";

const esLista = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

export function MiPerfil() {
  const t = useT();
  const { nombre, perfilCompleto, confirmarNombre } = useCuenta();
  const [perfil, setPerfil] = useState<PerfilVista | null>(null);
  const [cargado, setCargado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const pendienteConfirmar = Boolean(confirmarNombre || perfil?.confirmarNombre);
  /* Nombre ya confirmado (K-33): no se edita aquí. Mientras confirmarNombre esté pendiente (K-11), sí se puede corregir una vez. */
  const nombreFijo = (perfil?.nombre ?? nombre ?? "").trim();
  const nombreBloqueado = Boolean(nombreFijo) && !pendienteConfirmar;
  const nombreObligatorio = !nombreBloqueado;

  useEffect(() => {
    const ac = new AbortController();
    leerPerfil(ac.signal)
      .then(setPerfil)
      /* Si no se puede leer, el formulario queda vacío y se puede llenar igual. */
      .catch(() => undefined)
      .finally(() => {
        if (!ac.signal.aborted) setCargado(true);
      });
    return () => ac.abort();
  }, []);

  const guardar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    const f = new FormData(e.currentTarget);
    const texto = (k: string) => {
      const v = f.get(k);
      return typeof v === "string" ? v : "";
    };
    const nombreNuevo = nombreBloqueado ? "" : texto("nombre").trim();
    if (nombreObligatorio && !nombreNuevo) return setError(FALTA_NOMBRE);
    const cuerpo = { nombre: nombreNuevo || undefined, cedula: texto("cedula") || null, siglas: texto("siglas") || null, telefono: texto("telefono") || null };
    const datos = PerfilBodySchema.safeParse(cuerpo);
    if (!datos.success) {
      const campo = datos.error.issues[0]?.path[0];
      return setError(
        campo === "cedula" ? AUTH_MENSAJES.cedulaInvalida : campo === "telefono" ? AUTH_MENSAJES.telefonoInvalido : campo === "nombre" ? FALTA_NOMBRE : DATOS_INVALIDOS,
      );
    }
    setError(null);
    setEnviando(true);
    try {
      /* Se manda el cuerpo sin transformar: la API aplica el mismo esquema. */
      await completarPerfil(cuerpo);
      toast("Perfil actualizado");
      navigate("/panel");
    } catch (err) {
      const campos = errorField(err, "campos", esLista);
      if (err instanceof ApiError && err.status === 400)
        setError(
          campos?.includes("cedula")
            ? AUTH_MENSAJES.cedulaInvalida
            : campos?.includes("telefono")
              ? AUTH_MENSAJES.telefonoInvalido
              : campos?.includes("nombre")
                ? FALTA_NOMBRE
                : DATOS_INVALIDOS,
        );
      else setError(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <div className="main-head">
        <div>
          <h1>{t("Mi perfil")}</h1>
          <p>{t(perfilCompleto ? "Mantén tus datos al día." : "Completa tu perfil para continuar. Tu nombre aparece en tus certificados.")}</p>
        </div>
      </div>
      {!cargado ? (
        <div className="pf-card pf-cargando" aria-busy="true">
          {t("Cargando…")}
        </div>
      ) : (
        <form className="pf-card" onSubmit={guardar} noValidate aria-label={t("Mi perfil")}>
          <div className="pf-campos">
          <div className="form-row pf-ancho">
            <label className="l" htmlFor="pf-nombre">
              {t("Nombre completo")}
            </label>
            <input
              className="input"
              id="pf-nombre"
              name="nombre"
              autoComplete="name"
              maxLength={NOMBRE_MAX}
              defaultValue={perfil?.nombre ?? nombre ?? ""}
              required={nombreObligatorio}
              readOnly={nombreBloqueado}
              aria-describedby="pf-nombre-ayuda pf-error"
            />
            {nombreBloqueado ? (
              <small id="pf-nombre-ayuda" className="pf-ayuda pf-nombre-fijo">
                <span>{t("Así aparece tu nombre en tus constancias. Si hay un error, pide el cambio al administrador.")}</span>
                <a className="pf-nombre-cambio" href={waCambioNombre(nombreFijo)} target="_blank" rel="noopener noreferrer">
                  <Icon name="whatsapp" /> {t("Solicitar cambio por WhatsApp")}
                </a>
                <a className="pf-nombre-cambio" href={mailCambioNombre(nombreFijo)}>
                  <Icon name="mail" /> {t("o por correo")}
                </a>
              </small>
            ) : pendienteConfirmar ? (
              <small id="pf-nombre-ayuda" className="pf-ayuda">
                {t("Confirma o corrige tu nombre como quieres que aparezca en tus constancias. Al guardar ya no podrás editarlo.")}
              </small>
            ) : (
              <small id="pf-nombre-ayuda" className="pf-ayuda">
                {t("Escríbelo como quieres que aparezca en tus constancias. Solo podrás capturarlo una vez.")}
              </small>
            )}
          </div>
          <div className="form-row">
            <label className="l" htmlFor="pf-telefono">
              {t("Teléfono")}
            </label>
            <input
              className="input"
              id="pf-telefono"
              name="telefono"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={40}
              defaultValue={perfil?.telefono ?? ""}
              aria-describedby="pf-telefono-ayuda pf-error"
            />
            <small id="pf-telefono-ayuda" className="pf-ayuda">
              {t("Opcional. A 10 dígitos, o con lada internacional.")}
            </small>
          </div>
          <div className="form-row">
            <label className="l" htmlFor="pf-cedula">
              {t("Cédula profesional")}
            </label>
            <input
              className="input"
              id="pf-cedula"
              name="cedula"
              inputMode="numeric"
              maxLength={40}
              defaultValue={perfil?.cedula ?? ""}
              aria-describedby="pf-cedula-ayuda pf-error"
            />
            <small id="pf-cedula-ayuda" className="pf-ayuda">
              {t("Opcional. Solo dígitos, hasta 8.")}
            </small>
          </div>
          <div className="form-row pf-ancho">
            <label className="l" htmlFor="pf-siglas">
              {t("Profesión (siglas)")}
            </label>
            <input className="input" id="pf-siglas" name="siglas" autoComplete="off" maxLength={SIGLAS_MAX} defaultValue={perfil?.siglas ?? ""} aria-describedby="pf-siglas-ayuda pf-error" />
            <small id="pf-siglas-ayuda" className="pf-ayuda">
              {t("Opcional. Por ejemplo: MVZ.")}
            </small>
          </div>
          </div>
          {/* TODO(LFPDPPP): [FALTA DATO] texto definitivo del aviso de privacidad y, si el equipo lo decide, el mecanismo de
              consentimiento. Mientras tanto solo se enlaza la página legal existente. */}
          <p id="pf-error" role="alert" className="pf-error">
            {error ? t(error) : ""}
          </p>
          <div className="pf-pie">
            <p className="pf-aviso">
              <Icon name="shield-check" /> <span>
                {t("Consulta cómo tratamos tus datos en el")} <Link to="/legal/privacidad">{t("aviso de privacidad")}</Link>.
              </span>
            </p>
            <button className="btn btn-primary" type="submit" disabled={enviando}>
              <Icon name="check" /> {t(enviando ? "Guardando…" : "Guardar perfil")}
            </button>
          </div>
        </form>
      )}
    </>
  );
}
