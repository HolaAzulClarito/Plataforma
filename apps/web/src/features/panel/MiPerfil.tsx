/* /panel/perfil: completar o actualizar el perfil del médico (solo VITE_AUTH_MODE=supabase).
   PATCH /api/me/perfil PerfilBody -> 200 SesionInfo | 400 { campos: ["nombre"] } (el perfil no tiene nombre y no se envió).
   - Nombre: obligatorio si el perfil no lo tiene (sin nombre no se descarga la constancia); si ya lo tiene, se puede dejar.
   - Cédula: opcional (puede estar en trámite); solo dígitos, hasta 8 (CedulaSchema normaliza espacios y guiones).
   - Nivel: médico veterinario, estudiante u otro.
   SesionInfo no trae cédula ni nivel: el formulario no puede mostrarlos precargados. */
import { useState, type FormEvent } from "react";
import { AUTH_MENSAJES, NIVELES_ELEGIBLES, NOMBRE_MAX, PerfilBodySchema } from "@kiron/shared";
import { Link } from "react-router";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { ApiError, errorField } from "../../lib/api";
import { useCuenta } from "../../state/cuenta";
import { navigate } from "../../state/session";
import { toast } from "../../state/toasts";
import { completarPerfil, mensajeDeError } from "../auth/sesionReal";

const ETIQUETA_NIVEL: Record<(typeof NIVELES_ELEGIBLES)[number], string> = {
  medico_veterinario: "Médico veterinario",
  estudiante: "Estudiante",
  otro: "Otro",
};

const FALTA_NOMBRE = "Escribe tu nombre completo.";
const FALTA_NIVEL = "Elige tu nivel académico.";

const esLista = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

export function MiPerfil() {
  const t = useT();
  const { nombre, perfilCompleto } = useCuenta();
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const nombreObligatorio = !nombre;

  const guardar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    const f = new FormData(e.currentTarget);
    const texto = (k: string) => {
      const v = f.get(k);
      return typeof v === "string" ? v : "";
    };
    const nombreNuevo = texto("nombre").trim();
    if (nombreObligatorio && !nombreNuevo) return setError(FALTA_NOMBRE);
    const nivel = texto("nivel");
    if (!nivel) return setError(FALTA_NIVEL);
    const datos = PerfilBodySchema.safeParse({ nombre: nombreNuevo || undefined, cedula: texto("cedula") || null, nivel });
    if (!datos.success) {
      const campo = datos.error.issues[0]?.path[0];
      return setError(campo === "cedula" ? AUTH_MENSAJES.cedulaInvalida : campo === "nombre" ? FALTA_NOMBRE : FALTA_NIVEL);
    }
    setError(null);
    setEnviando(true);
    try {
      /* Se manda el cuerpo sin transformar: la API aplica el mismo esquema. */
      await completarPerfil({ nombre: nombreNuevo || undefined, cedula: texto("cedula") || null, nivel: datos.data.nivel });
      toast("Perfil actualizado");
      navigate("/panel");
    } catch (err) {
      const campos = errorField(err, "campos", esLista);
      if (err instanceof ApiError && err.status === 400) setError(campos?.includes("cedula") ? AUTH_MENSAJES.cedulaInvalida : campos?.includes("nombre") ? FALTA_NOMBRE : FALTA_NIVEL);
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
          <p>{t(perfilCompleto ? "Mantén tus datos al día." : "Completa tu perfil para continuar. Tu nombre aparece en tus constancias.")}</p>
        </div>
      </div>
      <form className="card" style={{ maxWidth: 560 }} onSubmit={guardar} noValidate aria-label={t("Mi perfil")}>
        <div className="form-row">
          <label className="l" htmlFor="pf-nombre">
            {t("Nombre completo")}
          </label>
          <input
            className="input"
            id="pf-nombre"
            name="nombre"
            autoComplete="name"
            maxLength={NOMBRE_MAX}
            defaultValue={nombre ?? ""}
            required={nombreObligatorio}
            aria-describedby="pf-error"
          />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="pf-cedula">
            {t("Cédula profesional")}
          </label>
          <input className="input" id="pf-cedula" name="cedula" inputMode="numeric" maxLength={40} aria-describedby="pf-cedula-ayuda pf-error" />
          <small id="pf-cedula-ayuda" style={{ color: "var(--muted)", fontSize: 12.5 }}>
            {t("Opcional. Solo dígitos, hasta 8.")}
          </small>
        </div>
        <div className="form-row">
          <label className="l" htmlFor="pf-nivel">
            {t("Nivel académico")}
          </label>
          <select className="select" id="pf-nivel" name="nivel" defaultValue="" required aria-describedby="pf-error">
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
        {/* TODO(LFPDPPP): [FALTA DATO] texto definitivo del aviso de privacidad y, si el equipo lo decide, el mecanismo de
            consentimiento. Mientras tanto solo se enlaza la página legal existente. */}
        <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "4px 0 12px" }}>
          {t("Consulta cómo tratamos tus datos en el")}{" "}
          <Link to="/legal/privacidad">{t("aviso de privacidad")}</Link>.
        </p>
        <p id="pf-error" role="alert" style={{ color: "var(--danger)", fontSize: 13.5, minHeight: "1.2em", margin: "0 0 12px" }}>
          {error ? t(error) : ""}
        </p>
        <button className="btn btn-primary" type="submit" disabled={enviando}>
          <Icon name="check" /> {t(enviando ? "Guardando…" : "Guardar perfil")}
        </button>
      </form>
    </>
  );
}
