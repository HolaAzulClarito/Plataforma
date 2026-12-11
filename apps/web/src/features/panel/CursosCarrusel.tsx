/* Carrusel de Mis cursos (10/12/2026): una sola fila horizontal para que la lista no ocupe tanto. Se ven varias
   tarjetas a la vez; las flechas avanzan una "página" y solo aparecen si hay más tarjetas de las que caben. En celular
   se desliza con el dedo (scroll nativo con snap). Al cambiar el filtro (reinicio) vuelve al inicio. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../components";
import { useT } from "../../i18n";

export function CursosCarrusel({ children, reinicio }: { children: ReactNode; reinicio: string }) {
  const t = useT();
  const pista = useRef<HTMLDivElement>(null);
  const [bordes, setBordes] = useState({ inicio: true, fin: true });

  const medir = useCallback(() => {
    const el = pista.current;
    if (!el) return;
    setBordes({ inicio: el.scrollLeft <= 4, fin: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    const el = pista.current;
    if (!el) return;
    el.scrollLeft = 0;
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [reinicio, medir]);

  const mover = (dir: 1 | -1) => {
    const el = pista.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" });
  };

  return (
    <section className="ccar" aria-roledescription={t("carrusel")} aria-label={t("Mis cursos")}>
      {!bordes.inicio ? (
        <button type="button" className="ccar-nav prev" aria-label={t("Ver cursos anteriores")} onClick={() => mover(-1)}>
          <Icon name="chevron-left" />
        </button>
      ) : null}
      <div className="ccar-pista" ref={pista} onScroll={medir}>
        {children}
      </div>
      {!bordes.fin ? (
        <button type="button" className="ccar-nav next" aria-label={t("Ver más cursos")} onClick={() => mover(1)}>
          <Icon name="chevron-right" />
        </button>
      ) : null}
    </section>
  );
}
