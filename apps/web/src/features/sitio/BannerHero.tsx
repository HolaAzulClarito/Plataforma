/* Banners del inicio (decisión del 15/12/2026; diseño "opción D" del 16/12/2026): imágenes que el equipo arma desde el
   administrador, en dos versiones: web (12:5) y móvil (4:5, hasta 640 px; sin ella, el celular muestra la web). Cada
   versión trae su encuadre (completa o rellenando, zoom y posición), porque las imágenes llegan de distintos tamaños.
   Una sola <img> dentro de <picture>: el encuadre va en variables CSS y la hoja de estilos elige el de cada pantalla.
   Opción D: el carrusel va en una tarjeta contenida y nada tapa la imagen. Con más de uno, debajo va la barra de
   controles: contador, barras de progreso (se llenan al ritmo del autoplay), texto del banner con su enlace y flechas.
   Autoplay cada 7 s; pausa con hover, foco, modal o pestaña oculta y retoma donde iba; apagado con movimiento reducido.
   En el celular también se desliza con el dedo. Abre el inicio; debajo va el buscador con sus píldoras (BuscadorInicio). */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { varsEncuadre, type Banner } from "@kiron/shared";
import type { CSSProperties } from "react";
import { Icon } from "../../components/Icon";
import { ExtLink } from "../../components/ui";
import { useT } from "../../i18n";
import { prefersReducedMotion } from "../../lib/motion";
import { useModalState } from "../../state/modal";

/* Ancho de pantalla hasta el que se usa la versión para celular, si la hay. */
export const BANNER_MOVIL_MAX = 640;
export const HERO_INTERVAL = 7000;
/* Distancia mínima del deslizamiento con el dedo para cambiar de banner. */
const SWIPE_MIN = 40;

const dos = (v: number) => String(v).padStart(2, "0");

export function BannerHero({ banners }: { banners: Banner[] }) {
  const t = useT();
  const [cur, setCur] = useState(0);
  const [restart, setRestart] = useState(0);
  const [hover, setHover] = useState(false);
  const [foco, setFoco] = useState(false);
  const [oculta, setOculta] = useState(false);
  const modal = useModalState() !== null;
  const [reducido] = useState(prefersReducedMotion);
  const ref = useRef<HTMLElement>(null);
  const restante = useRef(HERO_INTERVAL);
  const x0 = useRef<number | null>(null);
  const n = banners.length;
  const actual = Math.min(cur, n - 1);
  const auto = n > 1 && !reducido;
  const pausado = hover || foco || oculta || modal;

  const go = useCallback(
    (i: number) => {
      setCur(((i % n) + n) % n);
      setRestart((r) => r + 1);
    },
    [n],
  );

  useEffect(() => {
    const ver = () => setOculta(document.hidden);
    document.addEventListener("visibilitychange", ver);
    return () => document.removeEventListener("visibilitychange", ver);
  }, []);

  /* Cada banner nuevo arranca con el intervalo completo. */
  useEffect(() => {
    restante.current = HERO_INTERVAL;
  }, [actual, restart]);

  /* Temporizador con lo que le queda: al pausar se guarda el resto y al retomar sigue desde ahí, igual que la barra. */
  useEffect(() => {
    if (!auto || pausado) return;
    const inicio = Date.now();
    const id = setTimeout(() => setCur((c) => (c + 1) % n), restante.current);
    return () => {
      clearTimeout(id);
      restante.current = Math.max(0, restante.current - (Date.now() - inicio));
    };
  }, [auto, pausado, actual, restart, n]);

  const b = banners[actual];
  const clases = ["hero-banners", pausado && "paused", reducido && "sin-auto"].filter(Boolean).join(" ");

  return (
    <section
      className={clases}
      ref={ref}
      aria-roledescription={n > 1 ? "carrusel" : undefined}
      aria-label={t("Destacados de Kirón")}
      style={{ "--bnr-int": `${HERO_INTERVAL}ms` } as CSSProperties}
      onFocus={() => setFoco(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFoco(false);
      }}
    >
      <div className="wrap">
        <div className="bnr-card">
          <div
            className={b?.imagenMovil ? "bnr-stage m-alt" : "bnr-stage"}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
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
            {banners.map((s, i) => (
              <div
                key={s.id}
                className={["bnr-slide", i === actual && "on", s.imagenMovil && "has-m"].filter(Boolean).join(" ")}
                style={{ ...varsEncuadre("d", s.encuadre), ...(s.imagenMovil ? varsEncuadre("m", s.encuadreMovil) : {}) } as CSSProperties}
                role={n > 1 ? "group" : undefined}
                aria-roledescription={n > 1 ? "diapositiva" : undefined}
                aria-label={n > 1 ? t(`${i + 1} de ${n}`) : undefined}
                aria-hidden={i === actual ? undefined : true}
                inert={i === actual ? undefined : true}
              >
                <BannerLink enlace={s.enlace}>
                  <picture>
                    {s.imagenMovil ? <source media={`(max-width: ${BANNER_MOVIL_MAX}px)`} srcSet={s.imagenMovil} /> : null}
                    <img src={s.imagen ?? ""} alt={s.titulo} loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : undefined} decoding="async" />
                  </picture>
                </BannerLink>
              </div>
            ))}
          </div>
          {n > 1 ? (
            <div className="bnr-ctrl">
              <div className="bnr-count" aria-hidden="true">
                <b>{dos(actual + 1)}</b> <span>/ {dos(n)}</span>
              </div>
              <div className="bnr-bars">
                {banners.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    className={i === actual ? "on" : i < actual ? "done" : undefined}
                    aria-label={t(`Ir al destacado ${i + 1}`)}
                    aria-current={i === actual ? "true" : undefined}
                    onClick={() => go(i)}
                  >
                    {/* La key reinicia la animación de llenado en cada cambio de banner. */}
                    <i key={i === actual ? `${actual}-${restart}` : "x"} />
                  </button>
                ))}
              </div>
              <div className="bnr-cap">
                <span>{b?.titulo}</span>
                {b?.enlace ? (
                  <BannerLink enlace={b.enlace} className="bnr-cap-link" tabIndex={-1}>
                    {t("Ver más")} <Icon name="arrow-right" />
                  </BannerLink>
                ) : null}
              </div>
              <div className="bnr-arrows">
                <button className="bnr-arrow prev" type="button" aria-label={t("Anterior")} onClick={() => go(actual - 1)}>
                  <Icon name="chevron-left" />
                </button>
                <button className="bnr-arrow next" type="button" aria-label={t("Siguiente")} onClick={() => go(actual + 1)}>
                  <Icon name="chevron-right" />
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function BannerLink({ enlace, children, className = "bnr-link", tabIndex }: { enlace: string | null; children: ReactNode; className?: string; tabIndex?: number }) {
  if (!enlace) return <>{children}</>;
  if (enlace.startsWith("/")) return <Link className={className} to={enlace} tabIndex={tabIndex}>{children}</Link>;
  return (
    <ExtLink className={className} href={enlace} tabIndex={tabIndex}>
      {children}
    </ExtLink>
  );
}

/* Espacio reservado mientras llegan los banners: evita que la página brinque al aparecer. */
export function BannerHold() {
  return (
    <div className="hero-banners" aria-hidden="true">
      <div className="wrap">
        <div className="bnr-card bnr-hold" />
      </div>
    </div>
  );
}
