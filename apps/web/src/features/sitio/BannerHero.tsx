/* Banners del inicio (decisión del 15/12/2026): imágenes a todo lo ancho de la pantalla que el equipo arma desde el
   administrador, en dos versiones: web (3:1) y móvil (4:5, hasta 640 px; sin ella, el celular muestra la web). Cada
   versión trae su encuadre (completa o rellenando, zoom y posición), porque las imágenes llegan de distintos tamaños.
   Una sola <img> dentro de <picture>: el encuadre va en variables CSS y la hoja de estilos elige el de cada pantalla.
   Con más de uno: flechas, puntos y autoplay con las reglas del carrusel anterior (pausa con hover, foco o modal;
   apagado con movimiento reducido). La búsqueda y las estadísticas del inicio van debajo (`children`). */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { varsEncuadre, type Banner } from "@kiron/shared";
import type { CSSProperties } from "react";
import { Icon } from "../../components/Icon";
import { ExtLink } from "../../components/ui";
import { useT } from "../../i18n";
import { prefersReducedMotion } from "../../lib/motion";
import { isModalOpen } from "../../state/modal";
import { HERO_INTERVAL } from "./HeroCarousel";

/* Ancho de pantalla hasta el que se usa la versión para celular, si la hay. */
export const BANNER_MOVIL_MAX = 640;

export function BannerHero({ banners, children }: { banners: Banner[]; children?: ReactNode }) {
  const t = useT();
  const [cur, setCur] = useState(0);
  const [restart, setRestart] = useState(0);
  const ref = useRef<HTMLElement>(null);
  const n = banners.length;
  const actual = Math.min(cur, n - 1);

  const go = useCallback(
    (i: number) => {
      setCur(((i % n) + n) % n);
      setRestart((r) => r + 1);
    },
    [n],
  );

  useEffect(() => {
    if (n < 2 || prefersReducedMotion()) return;
    const id = setInterval(() => {
      const el = ref.current;
      if (!el) return;
      if (el.matches(":hover") || el.contains(document.activeElement) || isModalOpen()) return;
      setCur((c) => (c + 1) % n);
    }, HERO_INTERVAL);
    return () => clearInterval(id);
  }, [n, restart]);

  return (
    <section className="hero hero-banners" ref={ref} aria-roledescription={n > 1 ? "carrusel" : undefined} aria-label={t("Destacados de Kirón")}>
      <div className={banners[actual]?.imagenMovil ? "bnr-stage m-alt" : "bnr-stage"}>
        {banners.map((b, i) => (
          <div
            key={b.id}
            className={["bnr-slide", i === actual && "on", b.imagenMovil && "has-m"].filter(Boolean).join(" ")}
            style={{ ...varsEncuadre("d", b.encuadre), ...(b.imagenMovil ? varsEncuadre("m", b.encuadreMovil) : {}) } as CSSProperties}
            role={n > 1 ? "group" : undefined}
            aria-roledescription={n > 1 ? "diapositiva" : undefined}
            aria-label={n > 1 ? t(`${i + 1} de ${n}`) : undefined}
            aria-hidden={i === actual ? undefined : true}
            inert={i === actual ? undefined : true}
          >
            <BannerLink enlace={b.enlace}>
              <picture>
                {b.imagenMovil ? <source media={`(max-width: ${BANNER_MOVIL_MAX}px)`} srcSet={b.imagenMovil} /> : null}
                <img src={b.imagen ?? ""} alt={b.titulo} loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : undefined} decoding="async" />
              </picture>
            </BannerLink>
          </div>
        ))}
        {n > 1 ? (
          <>
            <button className="bnr-arrow prev" type="button" aria-label={t("Anterior")} onClick={() => go(actual - 1)}>
              <Icon name="chevron-left" />
            </button>
            <button className="bnr-arrow next" type="button" aria-label={t("Siguiente")} onClick={() => go(actual + 1)}>
              <Icon name="chevron-right" />
            </button>
            <div className="bnr-dots">
              {banners.map((b, i) => (
                <button
                  key={b.id}
                  type="button"
                  className={i === actual ? "on" : undefined}
                  aria-label={t(`Ir al destacado ${i + 1}`)}
                  aria-current={i === actual ? "true" : undefined}
                  onClick={() => go(i)}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function BannerLink({ enlace, children }: { enlace: string | null; children: ReactNode }) {
  if (!enlace) return <>{children}</>;
  if (enlace.startsWith("/")) return <Link className="bnr-link" to={enlace}>{children}</Link>;
  return (
    <ExtLink className="bnr-link" href={enlace}>
      {children}
    </ExtLink>
  );
}

/* Espacio reservado mientras llegan los banners: evita que la página brinque al aparecer. */
export function BannerHold() {
  return <div className="hero-banners bnr-hold" aria-hidden="true" />;
}
