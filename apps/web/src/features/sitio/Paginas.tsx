/* Farmacovigilancia (re-exportado) y páginas legales (privacidad y condiciones). */
import { useParams } from "react-router";
import { Notice, PageHead } from "../../components/ui";
import { useI18n } from "../../i18n";
import avisoPrivacidad from "./legal/aviso-privacidad.txt?raw";
import condicionesUso from "./legal/condiciones-uso.txt?raw";
import { bloquesLegales } from "./legal/bloques";

export { Farmacovigilancia } from "./Farmacovigilancia";

const AVISO = bloquesLegales(avisoPrivacidad);
const CONDICIONES = bloquesLegales(condicionesUso);

export function Legal() {
  const { t, lang } = useI18n();
  const { doc } = useParams();
  const priv = doc !== "condiciones";
  return (
    <>
      <PageHead eyebrow="Legal" title={priv ? "Aviso de privacidad" : "Condiciones de uso"} />
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap prose">
          {lang === "en" ? <Notice>{t("Este documento solo está disponible en español.")}</Notice> : null}
          <div lang="es">
            {(priv ? AVISO : CONDICIONES).map((b, i) =>
              b.tipo === "h2" ? (
                <h2 key={i}>{b.texto}</h2>
              ) : b.tipo === "h3" ? (
                <h3 key={i}>{b.texto}</h3>
              ) : (
                <p key={i}>
                  {b.termino ? <b>{b.termino} </b> : null}
                  {b.texto}
                </p>
              ),
            )}
          </div>
        </div>
      </section>
    </>
  );
}
