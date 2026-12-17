/* Carrusel infinito de banderas de los países con presencia (15/12/2026, referencia: Banderitas.html del sitio actual).
   - Las banderas viven en public/img/banderas (descargadas del WordPress de Kirón, que esta plataforma reemplaza).
   - La lista se pinta dos veces para que el bucle no salte; la copia está oculta para lectores de pantalla.
   - Se pausa con el mouse encima. Con movimiento reducido no se mueve: las banderas quedan centradas en varias filas.
   - Un país sin bandera registrada se muestra con su nombre y un globo. */
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";

const BANDERAS: Record<string, string> = {
  México: "mexico",
  Guatemala: "guatemala",
  Honduras: "honduras",
  Nicaragua: "nicaragua",
  "Costa Rica": "costa-rica",
  Panamá: "panama",
  Bolivia: "bolivia",
  "Emiratos Árabes Unidos": "emiratos-arabes-unidos",
  "Arabia Saudita": "arabia-saudita",
  Qatar: "qatar",
  Nigeria: "nigeria",
  "República de Benín": "benin",
};

export const banderaDe = (pais: string): string | null => (BANDERAS[pais] ? `/img/banderas/${BANDERAS[pais]}.png` : null);

function Lista({ paises, copia }: { paises: string[]; copia?: boolean }) {
  const t = useT();
  return (
    <ul className="flags-list" aria-hidden={copia || undefined}>
      {paises.map((p) => {
        const src = banderaDe(p);
        return (
          <li key={p} className="flag">
            <span className="flag-img">{src ? <img src={src} alt="" width={300} height={170} loading="lazy" /> : <Icon name="globe" />}</span>
            <span className="flag-n">{t(p)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/* variante "ancho": a todo lo ancho bajo un título (Distribuidores en el mundo, 17/12/2026), con menos aire que en el inicio. */
export function Banderas({ paises, variante }: { paises: string[]; variante?: "ancho" }) {
  const t = useT();
  if (!paises.length) return null;
  return (
    /* Franja blanca a todo lo ancho al pie de la sección oscura (15/12/2026). */
    <div className={variante === "ancho" ? "flags-banda flags-ancho" : "flags-banda"}>
      <div className="flags" role="region" aria-label={t("Países con presencia")}>
        <div className="flags-track">
          <Lista paises={paises} />
          <Lista paises={paises} copia />
        </div>
      </div>
    </div>
  );
}
