/* Farmacovigilancia (re-exportado) y páginas legales (privacidad y condiciones). */
import { useParams } from "react-router";
import { Icon } from "../../components/Icon";
import { Notice, PageHead } from "../../components/ui";
import { useT } from "../../i18n";

export { Farmacovigilancia } from "./Farmacovigilancia";

export function Legal() {
  const t = useT();
  const { doc } = useParams();
  const priv = doc !== "condiciones";
  const block = (h: string, p: string) => (
    <>
      <h3>{t(h)}</h3>
      <p>{t(p)}</p>
    </>
  );
  return (
    <>
      <PageHead eyebrow="Legal" title={priv ? "Aviso de privacidad" : "Condiciones de uso"} />
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap prose">
          <Notice tone="warn">{t("Texto provisional. El texto legal vigente de Kirón se migra tal cual desde el sitio actual y lo valida su área legal.")}</Notice>
          {priv ? (
            <>
              {block("Responsable", "Laboratorios Kirón México. Razón social y domicilio: se toman del aviso vigente.")}
              {block("Datos que tratamos", "De médicos: nombre, correo, WhatsApp y cédula profesional.")}
              {block("Finalidades", "Cuenta y verificación profesional, academia, webinars y certificados, Club MVZ y atención por el asistente de preguntas frecuentes.")}
              {block("Transferencias", "Proveedores de nube, transmisión de video y correo, conforme a la LFPDPPP.")}
              {block("Derechos ARCO", "Desde tu perfil puedes descargar o borrar tus datos. También puedes escribir a [correo de privacidad].")}
            </>
          ) : (
            <>
              {block("Uso del sitio", "El contenido técnico es de uso exclusivo del Médico Veterinario Zootecnista.")}
              {block("Academia", "Inscripción a cursos, webinars y certificados.")}
              {block("Club MVZ", "Reglas para sumar y canjear puntos.")}
            </>
          )}
          <p>
            <a className="link-arrow" href="https://kironmexico.com/" target="_blank" rel="noopener noreferrer">
              {t("Ver el texto vigente en el sitio actual")} <Icon name="arrow-right" />
            </a>
          </p>
        </div>
      </section>
    </>
  );
}
