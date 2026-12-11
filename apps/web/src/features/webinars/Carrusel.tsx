/* Carrusel de próximos webinars en el panel del médico (decisión del 09/12/2026): solo los más próximos (hasta
   CARRUSEL_MAX), de uno en uno. Tarjeta clara (rediseño del 10/12/2026): el flyer completo a la izquierda en su propia
   proporción, sin recorte ni fondo de relleno, y los datos con el botón a la derecha (debajo en celular). Flechas y
   puntos abajo. Avanza solo cada CARRUSEL_INTERVALO; se pausa con el cursor encima, con el foco dentro o con
   un modal abierto. En celular se desliza con el dedo. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type TouchEvent } from "react";
import { Link } from "react-router";
import { estadoWebinar, type WebinarSummary } from "@kiron/shared";
import { ApiStatus, Icon } from "../../components";
import { useI18n, useT } from "../../i18n";
import { useApi } from "../../lib/api";
import { isModalOpen } from "../../state/modal";
import { useWebinarStatus } from "./actions";
import { Flyer } from "./Flyer";

export const CARRUSEL_MAX = 5;
export const CARRUSEL_INTERVALO = 6000;
export const SIN_WEBINARS = "No hay webinars programados";

/* Publicados que no han terminado, del más cercano al más lejano. */
export const proximosDe = (list: WebinarSummary[], ahora = Date.now()) =>
  list
    .filter((w) => ["programado", "en_vivo"].includes(estadoWebinar(w, ahora)))
    .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio))
    .slice(0, CARRUSEL_MAX);

function Diapositiva({ w, i, n, activa }: { w: WebinarSummary; i: number; n: number; activa: boolean }) {
  const t = useT();
  const { lang } = useI18n();
  const st = useWebinarStatus(w.slug).data;
  const titulo = lang === "en" && w.tituloEn ? w.tituloEn : w.titulo;
  const vivo = estadoWebinar(w) === "en_vivo";
  return (
    <div className="wcar-slide" role="group" aria-roledescription={t("diapositiva")} aria-label={t(`${i + 1} de ${n}`)} aria-hidden={!activa} inert={!activa}>
      {/* El flyer en su proporción (ajustar): sin recorte y sin fondo de relleno; el marco se ajusta a la imagen. */}
      <div className={w.flyer ? "wcar-img" : "wcar-img vacio"}>
        {w.flyer ? (
          <Flyer src={w.flyer} alt={`${t("Flyer del webinar")}: ${titulo}`} loading={i === 0 ? "eager" : "lazy"} ajustar />
        ) : (
          <Icon name="video" />
        )}
      </div>
      <div className="wcar-bar">
        <span className={vivo ? "wcar-tag vivo" : "wcar-tag"}>
          <Icon name="video" /> {t(vivo ? "En vivo ahora" : "Próximo webinar")}
        </span>
        <h3>{titulo}</h3>
        <ul className="wcar-datos">
          <li>
            <Icon name="user" /> {w.grado} {w.ponente}
          </li>
          <li>
            <Icon name="calendar" /> {w.fecha}
          </li>
          <li>
            <Icon name="clock" /> {w.hora} {t("Hrs (México)")}
          </li>
        </ul>
        <Link className={st?.registrado ? "btn btn-ghost" : "btn btn-accent"} to={`/webinar/${w.slug}`}>
          {st?.registrado ? (
            <>
              <Icon name="check" /> {t("Ya estás registrado")}
            </>
          ) : (
            <>
              <Icon name="calendar" /> {t("Ver y registrarme")}
            </>
          )}
        </Link>
      </div>
    </div>
  );
}

/* Estado compartido de los carruseles de webinars: diapositiva actual, avance automático cada CARRUSEL_INTERVALO (se
   pausa con el cursor encima, con el foco del teclado dentro o con un modal abierto) y deslizamiento con el dedo. */
export function useCarrusel(n: number) {
  const [cur, setCur] = useState(0);
  const [restart, setRestart] = useState(0);
  const ref = useRef<HTMLElement>(null);
  const toque = useRef<number | null>(null);
  const actual = n ? Math.min(cur, n - 1) : 0;

  const go = useCallback(
    (i: number) => {
      if (!n) return;
      setCur(((i % n) + n) % n);
      setRestart((r) => r + 1);
    },
    [n],
  );

  useEffect(() => {
    /* Avanza solo también con movimiento reducido (Windows lo activa al apagar los efectos de animación): ahí el cambio
       es directo, sin deslizamiento (CSS). Se pausa con el cursor encima o con el foco del teclado dentro; un clic en
       las flechas no lo detiene. */
    if (n < 2) return;
    const id = setInterval(() => {
      const el = ref.current;
      if (!el || document.hidden || el.matches(":hover") || el.querySelector(":focus-visible") || isModalOpen()) return;
      setCur((c) => (c + 1) % n);
    }, CARRUSEL_INTERVALO);
    return () => clearInterval(id);
  }, [n, restart]);

  const onTouchStart = (e: TouchEvent) => {
    toque.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const x0 = toque.current;
    const x1 = e.changedTouches[0]?.clientX;
    toque.current = null;
    if (x0 === null || x1 === undefined || Math.abs(x1 - x0) < 40) return;
    go(actual + (x1 < x0 ? 1 : -1));
  };
  return { actual, go, ref, onTouchStart, onTouchEnd };
}

/* Los flyers no miden lo mismo: el carrusel toma el alto de la diapositiva visible (y lo sigue si cambia, por ejemplo
   cuando termina de cargar la imagen). Sin medición (pruebas), el alto queda automático. */
export function useAltoActivo(actual: number, n: number) {
  const track = useRef<HTMLDivElement>(null);
  const [alto, setAlto] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const el = track.current?.children[actual] as HTMLElement | undefined;
    if (!el) return;
    const medir = () => setAlto(el.offsetHeight || undefined);
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [actual, n]);
  return { track, alto };
}

export function WebinarCarousel() {
  const t = useT();
  const list = useApi<WebinarSummary[]>("/api/webinars");
  const proximos = proximosDe(list.data ?? []);
  const n = proximos.length;
  const { actual, go, ref, onTouchStart, onTouchEnd } = useCarrusel(n);
  const { track, alto } = useAltoActivo(actual, n);

  if (!list.data) return <ApiStatus loading={list.loading} error={list.error} onRetry={list.refetch} />;
  if (!n)
    return (
      <div className="panel rv live-card">
        <div className="lc-body">
          <span className="badge badge-dark">
            <Icon name="video" /> {t("Webinar")}
          </span>
          <p>{t("Por ahora no hay webinars programados. Te avisaremos cuando se publique el siguiente.")}</p>
        </div>
      </div>
    );

  return (
    <section className="wcar rv" ref={ref} aria-roledescription={t("carrusel")} aria-label={t("Próximos webinars")} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="wcar-vista" style={{ height: alto }}>
        <div className="wcar-track" ref={track} style={{ transform: `translateX(-${actual * 100}%)` }}>
          {proximos.map((w, i) => (
            <Diapositiva key={w.slug} w={w} i={i} n={n} activa={i === actual} />
          ))}
        </div>
      </div>
      {/* Flechas y puntos abajo, fuera del flyer, para no taparlo. */}
      {n > 1 ? (
        <div className="wcar-ctrl">
          <button type="button" className="wcar-nav" aria-label={t("Ver el webinar anterior")} onClick={() => go(actual - 1)}>
            <Icon name="chevron-left" />
          </button>
          <div className="wcar-dots">
            {proximos.map((w, i) => (
              <button key={w.slug} type="button" aria-label={t(`Ir al webinar ${i + 1}`)} aria-current={i === actual} onClick={() => go(i)} />
            ))}
          </div>
          <button type="button" className="wcar-nav" aria-label={t("Ver el webinar siguiente")} onClick={() => go(actual + 1)}>
            <Icon name="chevron-right" />
          </button>
        </div>
      ) : null}
    </section>
  );
}
