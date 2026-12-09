/* Próximos webinars de la Academia en carrusel (09/12/2026): la tarjeta grande del flyer (NextWebinar), de uno en uno,
   con flechas, puntos y avance automático (useCarrusel). Abajo solo va el botón "Ver más webinars próximos". */
import type { NextWebinar as NextWebinarData, WebinarSummary } from "@kiron/shared";
import { Icon } from "../../components";
import { useI18n, useT } from "../../i18n";
import { useApi } from "../../lib/api";
import { proximosDe, useAltoActivo, useCarrusel } from "./Carrusel";
import { NextWebinar } from "./NextWebinar";

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];

/* El resumen público (fecha DD/MM/AAAA y hora del centro de México) en la forma de la tarjeta grande. */
export const resumenANext = (w: WebinarSummary, lang: string): NextWebinarData => {
  const [d, m, y] = w.fecha.split("/").map(Number) as [number, number, number];
  return {
    date: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    startsAt: w.inicio,
    dow: DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!,
    day: String(d),
    month: MESES[m - 1]!,
    year: String(y),
    time: `${w.hora} Hrs`,
    title: lang === "en" && w.tituloEn ? w.tituloEn : w.titulo,
    sub: (lang === "en" && w.subtituloEn ? w.subtituloEn : w.subtitulo) ?? "",
    deg: w.grado,
    speaker: w.ponente,
    img: w.flyer ?? "",
    slug: w.slug,
    modo: w.modo,
  };
};

/* respaldo: la tarjeta de GET /api/webinars/proximo, por si el listado no trae próximos (datos de ejemplo). */
export function ProximosCarrusel({ respaldo }: { respaldo?: NextWebinarData }) {
  const t = useT();
  const { lang } = useI18n();
  const list = useApi<WebinarSummary[]>("/api/webinars");
  const proximos = proximosDe(list.data ?? []);
  const n = proximos.length;
  const { actual, go, ref, onTouchStart, onTouchEnd } = useCarrusel(n);
  const { track, alto } = useAltoActivo(actual, n);

  if (!n) return list.data && respaldo ? <NextWebinar webinar={respaldo} /> : null;
  return (
    <section className="pw-car rv" ref={ref} aria-roledescription={t("carrusel")} aria-label={t("Próximos webinars")} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="pw-car-vista" style={{ height: alto }}>
        <div className="pw-car-track" ref={track} style={{ transform: `translateX(-${actual * 100}%)` }}>
          {proximos.map((w, i) => (
            <div
              key={w.slug}
              className="pw-car-slide"
              role="group"
              aria-roledescription={t("diapositiva")}
              aria-label={t(`${i + 1} de ${n}`)}
              aria-hidden={i !== actual}
              inert={i !== actual}
            >
              <NextWebinar webinar={resumenANext(w, lang)} revelar={false} />
            </div>
          ))}
        </div>
      </div>
      {n > 1 ? (
        <div className="pw-car-ctrl">
          <button type="button" className="wcar-nav prev" aria-label={t("Ver el webinar anterior")} onClick={() => go(actual - 1)}>
            <Icon name="chevron-left" />
          </button>
          <div className="pw-car-dots">
            {proximos.map((w, i) => (
              <button key={w.slug} type="button" aria-label={t(`Ir al webinar ${i + 1}`)} aria-current={i === actual} onClick={() => go(i)} />
            ))}
          </div>
          <button type="button" className="wcar-nav next" aria-label={t("Ver el webinar siguiente")} onClick={() => go(actual + 1)}>
            <Icon name="chevron-right" />
          </button>
        </div>
      ) : null}
    </section>
  );
}
