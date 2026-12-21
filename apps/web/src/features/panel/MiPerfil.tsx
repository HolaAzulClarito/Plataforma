/* /panel/perfil: completar o actualizar el perfil del médico (solo VITE_AUTH_MODE=supabase).
   GET   /api/me/perfil -> PerfilVista: precarga nombre, cédula, siglas, teléfono y foto.
   PATCH /api/me/perfil PerfilBody -> 200 SesionInfo | 400 { campos: [...] }.
   PUT / DELETE /api/me/perfil/foto: la foto se guarda en cuanto se elige (no espera a "Guardar perfil").
   - Nombre: obligatorio si el perfil no lo tiene (sin nombre no se descarga la constancia). Se captura una sola vez
     (K-33): con nombre registrado el campo queda bloqueado y se pide el cambio por WhatsApp al administrador.
   - Cédula: opcional (puede estar en trámite); solo dígitos, hasta 8 (CedulaSchema normaliza espacios y guiones).
   - Profesión: siglas en texto libre (MVZ, PMVZ…), opcional.
   - Teléfono: opcional; 10 dígitos o con lada internacional hasta 15 (TelefonoSchema quita espacios y guiones).
   - Foto: el navegador la recorta a cuadrado y la reduce a 400 px antes de subirla. */
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { AUTH_MENSAJES, NOMBRE_MAX, PerfilBodySchema, SIGLAS_MAX, type PerfilVista } from "@kiron/shared";
import { Link } from "react-router";
import { mailCambioNombre, waCambioNombre } from "../../app/links";
import { confirmAction, textoConfirmacion } from "../../components/Confirmar";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { ApiError, errorField } from "../../lib/api";
import { fijarFotoCuenta, iniciales, useCuenta } from "../../state/cuenta";
import { navigate } from "../../state/session";
import { toast } from "../../state/toasts";
import { completarPerfil, leerPerfil, mensajeDeError, quitarFotoPerfil, subirFotoPerfil } from "../auth/sesionReal";

const FALTA_NOMBRE = "Escribe tu nombre completo.";
const DATOS_INVALIDOS = "Revisa los datos del formulario.";
const FOTO_LADO = 400;

const esLista = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/* Recorta al centro en cuadrado y reduce a 400 × 400. WebP si el navegador lo genera; si no, JPG. */
async function prepararFoto(archivo: File): Promise<string> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error("imagen"));
      i.src = url;
    });
    const lado = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = FOTO_LADO;
    const ctx = canvas.getContext("2d");
    if (!ctx || !lado) throw new Error("imagen");
    ctx.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, FOTO_LADO, FOTO_LADO);
    const webp = canvas.toDataURL("image/webp", 0.85);
    return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function FotoPerfil({ foto, nombre, onCambio }: { foto: string | null; nombre: string | null; onCambio: (foto: string | null) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const elegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) return setError(AUTH_MENSAJES.fotoInvalida);
    setError(null);
    setOcupado(true);
    try {
      const r = await subirFotoPerfil(await prepararFoto(archivo));
      onCambio(r.foto);
      toast("Foto actualizada");
    } catch (err) {
      setError(err instanceof ApiError ? mensajeDeError(err) : AUTH_MENSAJES.fotoInvalida);
    } finally {
      setOcupado(false);
    }
  };

  const quitar = async () => {
    setError(null);
    setOcupado(true);
    try {
      await quitarFotoPerfil();
      onCambio(null);
      toast("Foto eliminada");
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="pf-foto">
      <span className="pf-foto-img" aria-hidden={foto ? undefined : true}>
        {foto ? <img src={foto} alt={t("Tu foto de perfil")} width={88} height={88} /> : (iniciales(nombre) ?? <Icon name="user" />)}
      </span>
      <div className="pf-foto-txt">
        <b>{t("Foto de perfil")}</b>
        <small>{t("JPG, PNG o WebP. Se recorta en cuadrado.")}</small>
        <div className="pf-foto-acc">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => input.current?.click()} disabled={ocupado}>
            <Icon name="upload" /> {t(ocupado ? "Guardando…" : foto ? "Cambiar foto" : "Subir foto")}
          </button>
          {foto ? (
            <button
              type="button"
              className="pf-foto-quitar"
              onClick={() => confirmAction({ title: "Quitar foto", message: textoConfirmacion("Se quita tu foto de perfil."), confirm: "Quitar", onConfirm: quitar })}
              disabled={ocupado}
            >
              {t("Quitar")}
            </button>
          ) : null}
        </div>
        {error ? (
          <small role="alert" className="pf-foto-error">
            {t(error)}
          </small>
        ) : null}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={elegir} aria-label={t("Elegir foto de perfil")} />
    </div>
  );
}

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
          <FotoPerfil foto={perfil?.foto ?? null} nombre={perfil?.nombre ?? nombre} onCambio={(foto) => {
              setPerfil((p) => (p ? { ...p, foto } : p));
              fijarFotoCuenta(foto);
            }}
          />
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
