/* Banners del inicio (decisión del 15/12/2026): imágenes en una tarjeta contenida (16/12/2026) que el equipo arma desde el
   administrador, en dos versiones: web (12:5) y móvil (4:5, hasta 640 px; sin ella, el celular muestra la web). Cada
   versión trae su encuadre (completa o rellenando, zoom y posición), porque las imágenes llegan de distintos tamaños.
   Una sola <img> dentro de <picture>: el encuadre va en variables CSS y la hoja de estilos elige el de cada pantalla.
   Con más de uno: flechas y puntos encima de la imagen, autoplay cada 7 s (pausa con hover, foco o modal; apagado con
   movimiento reducido) y deslizamiento con el dedo en el celular. La barra de controles de abajo se probó y se quitó (16/12/2026).
   Abre el inicio; debajo va el buscador con sus píldoras (BuscadorInicio). */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { varsEncuadre, type Banner } from "@kiron/shared";
import type { CSSProperties } from "react";
import { Icon } from "../../components/Icon";
import { ExtLink } from "../../components/ui";
import { useT } from "../../i18n";
import { prefersReducedMotion } from "../../lib/motion";
import { isModalOpen } from "../../state/modal";

/* Ancho de pantalla hasta el que se usa la versión para celular, si la hay. */
export const BANNER_MOVIL_MAX = 640;
export const HERO_INTERVAL = 7000;
/* Distancia mínima del deslizamiento con el dedo para cambiar de banner. */
const SWIPE_MIN = 40;

export function BannerHero({ banners }: { banners: Banner[] }) {
  const t = useT();
  const [cur, setCur] = useState(0);
  const [restart, setRestart] = useState(0);
  const ref = useRef<HTMLElement>(null);
  const x0 = useRef<number | null>(null);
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
    <section className="hero-banners" ref={ref} aria-roledescription={n > 1 ? "carrusel" : undefined} aria-label={t("Destacados de Kirón")}>
      <div className="wrap">
        <div
          className={banners[actual]?.imagenMovil ? "bnr-stage m-alt" : "bnr-stage"}
          onTouchStart={(e) => {
            x0.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            const ini = x0.current;
            x0.current = null;
            const fin = e.changedTouches[0]?.clientX;
            if (n < 2 || ini === null || fin === undefined) return;
            const dx = fin - ini;
            if (Math.abs(dx) > SWIPE_MIN) go(actual + (dx < 0 ? 1 : -1));
          }}
        >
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
      </div>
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
  return (
    <div className="hero-banners" aria-hidden="true">
      <div className="wrap">
        <div className="bnr-hold" />
      </div>
    </div>
  );
}
