/* Secciones del inicio rediseñadas (15/12/2026): buscador bajo los banners, "Tu panel" y "Lo que encuentras aquí".
   - Buscador: el de siempre (APP.search) con sus cuatro píldoras; manda al catálogo con ?q=.
   - Tu panel: lista de lo que guarda la cuenta y una captura real del panel del médico.
   - Lo que encuentras aquí: mosaico con datos reales (calificación, cifras y cursos mejor calificados de la academia, fecha del próximo
     webinar, zonas de representación). */
import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router";
import { type Course, type NextWebinar as NextWebinarData, type Product } from "@kiron/shared";
import { Icon, type IconName } from "../../components/Icon";
import { useT } from "../../i18n";
import { useApi } from "../../lib/api";
import { SAMPLE_FOLIO } from "../../app/links";
import { GatedLink } from "../auth";
import { ALL, filterProducts } from "./catalog";

/* ---------- Buscador ---------- */

const CHIPS = [
  "Oftálmicos",
  "Cardiológicos",
  "Endoparasiticidas",
  "Biológicos",
];

export function BuscadorInicio() {
  const t = useT();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const deferredQ = useDeferredValue(q);
  const productos = useApi<Product[]>(touched ? "/productos" : null);

  const trimmed = deferredQ.trim();
  const matches = useMemo(
    () => (trimmed && productos.data ? filterProducts(productos.data, { cat: ALL, q: trimmed, sort: "rel" }) : []),
    [productos.data, trimmed],
  );
  const top = matches.slice(0, 6);
  const showPanel = open && q.trim().length > 0;

  /* Atajo de escritorio: "/" enfoca el buscador si no se está escribiendo en otro campo. */
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const val = q.trim();
    setOpen(false);
    navigate("/productos?q=" + encodeURIComponent(val));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!showPanel || !top.length) {
      if (e.key === "Escape") setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % top.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? top.length - 1 : i - 1));
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    } else if (e.key === "Enter" && active >= 0 && top[active]) {
      e.preventDefault();
      setOpen(false);
      navigate(`/producto/${top[active]!.slug}`);
    }
  };

  return (
    <div className="hero-find hf-inicio">
      <div className="wrap">
        <div className="hf-caja">
        <div className="hf-intro">
          <span className="eyebrow">{t("Catálogo")}</span>
          <h2 className="hf-titulo">{t("¿Qué producto buscas?")}</h2>
          <p>{t("Escribe el nombre, el principio activo o la indicación y verás coincidencias al instante.")}</p>
        </div>
        <div className="hf-busqueda">
        <div className="hero-search-wrap" ref={boxRef}>
          <form className="hero-search" role="search" onSubmit={onSubmit}>
            <Icon name="search" />
            <input
              ref={inputRef}
              name="q"
              value={q}
              onFocus={() => {
                setTouched(true);
                setOpen(true);
              }}
              onChange={(e) => {
                setTouched(true);
                setQ(e.target.value);
                setOpen(true);
                setActive(-1);
              }}
              onKeyDown={onKeyDown}
              placeholder={t("Busca por producto o clasificación")}
              aria-label={t("Busca por producto o clasificación")}
              aria-expanded={showPanel}
              aria-autocomplete="list"
              autoComplete="off"
            />
            {q ? (
              <button
                type="button"
                className="hero-search-clear"
                aria-label={t("Limpiar búsqueda")}
                onClick={() => {
                  setQ("");
                  setActive(-1);
                  inputRef.current?.focus();
                }}
              >
                <Icon name="x" />
              </button>
            ) : (
              <kbd className="hf-kbd" title={t("Pulsa / para buscar")} aria-hidden="true">
                /
              </kbd>
            )}
            <button className="btn btn-accent hf-btn" type="submit" aria-label={t("Buscar")}>
              <span className="hf-btn-t">{t("Buscar")}</span>
              <Icon name="arrow-right" />
            </button>
          </form>
          {showPanel ? (
            <div className="hero-suggest" role="listbox" aria-label={t("Resultados sugeridos")}>
              {productos.loading && !productos.data ? (
                <div className="hero-suggest-empty">{t("Buscando...")}</div>
              ) : top.length ? (
                <>
                  {top.map((p, idx) => (
                    <Link
                      key={p.slug}
                      to={`/producto/${p.slug}`}
                      role="option"
                      aria-selected={idx === active}
                      className={idx === active ? "hero-suggest-item on" : "hero-suggest-item"}
                      onClick={() => setOpen(false)}
                    >
                      <span className="hero-suggest-main">
                        <b>{p.name}</b>
                        {p.active ? <small>{p.active}</small> : null}
                      </span>
                      <span className="hero-suggest-cat">{t(p.cat)}</span>
                    </Link>
                  ))}
                  <Link className="hero-suggest-all" to={`/productos?q=${encodeURIComponent(q.trim())}`} onClick={() => setOpen(false)}>
                    {t("Ver todos los resultados")} ({matches.length}) <Icon name="arrow-right" />
                  </Link>
                </>
              ) : (
                <div className="hero-suggest-empty">
                  {t("Sin resultados para")} “{q.trim()}”
                </div>
              )}
            </div>
          ) : null}
        </div>
        <div className="hero-chips">
          <span className="hf-chips-t">{t("Más buscados")}</span>
          {CHIPS.map((c) => (
            <Link key={c} to={`/productos?q=${encodeURIComponent(c)}`}>
              {t(c)}
            </Link>
          ))}
        </div>
        </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Tu panel ----------
   Rediseño del 15/12/2026: sin maqueta inventada. A la izquierda, lo que guarda la cuenta en una lista sobria; a la
   derecha, una captura real del panel del médico (demo, con datos de ejemplo). Si el panel cambia mucho, se vuelve a
   tomar: public/img/academia/panel-medico.webp, 1600 × 928, sin el encabezado del sitio. */

const BENEFICIOS: Array<{
  to: string;
  title: string;
  text: string;
  icon: IconName;
  gated?: boolean;
}> = [
  {
    to: "/academia?tab=webinars",
    title: "Webinars en vivo",
    text: "Se ven dentro del sitio y tu asistencia se registra sola.",
    icon: "video",
  },
  {
    to: "/academia?tab=cursos",
    title: "Cursos y diplomados",
    text: "Avanzas a tu ritmo y retomas donde te quedaste, en el celular o en la computadora.",
    icon: "graduation-cap",
  },
  {
    to: "/panel/constancias",
    title: "Constancias con folio y QR",
    text: "Se quedan en tu cuenta y cualquiera puede verificarlas en el sitio.",
    icon: "qr-code",
    gated: true,
  },
  {
    to: "/panel/club",
    title: "Club MVZ",
    text: "Cada curso suma puntos que cambias por cursos y promociones.",
    icon: "gift",
    gated: true,
  },
];

export function PanelSeccion() {
  const t = useT();
  return (
    <section className="sec hp-sec">
      <div className="wrap hp">
        <div className="hp-txt">
          <span className="eyebrow">{t("Academia Kirón")}</span>
          <h2 className="h-lg hp-h">
            {t("Lo que estudias se queda en tu cuenta")}
          </h2>
          <p className="lead hp-lead">
            {t(
              "Entras con tu correo y ahí está todo: los cursos que llevas, los webinars a los que asististe, tus constancias y tus puntos.",
            )}
          </p>
          <ul className="hp-lista">
            {BENEFICIOS.map((b) => {
              const cuerpo = (
                <>
                  {/* El ícono solo se ve en móvil, donde la lista pasa a mosaico. */}
                  <i className="hp-ico" aria-hidden="true">
                    <Icon name={b.icon} />
                  </i>
                  <span>
                    <b>{t(b.title)}</b>
                    <small>{t(b.text)}</small>
                  </span>
                  <Icon name="arrow-right" />
                </>
              );
              return (
                <li key={b.to}>
                  {b.gated ? (
                    <GatedLink to={b.to} role="mvz" className="hp-fila">
                      {cuerpo}
                    </GatedLink>
                  ) : (
                    <Link to={b.to} className="hp-fila">
                      {cuerpo}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="hp-ctas">
            <GatedLink to="/panel" role="mvz" className="btn btn-primary">
              {t("Ver mi panel")} <Icon name="arrow-right" />
            </GatedLink>
            <Link to="/academia" className="hp-link">
              {t("Conoce la academia")}
            </Link>
          </div>
        </div>
        <figure className="hp-fig">
          <img
            className="hp-captura"
            src="/img/academia/panel-medico.webp"
            alt={t(
              "Panel del médico: cursos en curso con su avance y certificados recientes para descargar en PDF",
            )}
            width={1600}
            height={928}
            loading="lazy"
          />
          <figcaption>
            {t(
              "Así se ve el panel del médico en la plataforma (datos de ejemplo).",
            )}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

/* ---------- Lo que encuentras aquí ---------- */

function Ir({ children }: { children: string }) {
  const t = useT();
  return (
    <span className="hx-go">
      {t(children)}
      <span className="hx-go-c" aria-hidden="true">
        <Icon name="arrow-right" />
      </span>
    </span>
  );
}

function Portada({ src }: { src: string }) {
  const [ok, setOk] = useState(true);
  return ok ? (
    <img src={src} alt="" loading="lazy" onError={() => setOk(false)} />
  ) : null;
}

export function ExploraSeccion({
  rating,
  cursos,
  webinar,
  zonas,
}: {
  rating: string | null;
  cursos: Course[];
  webinar?: NextWebinarData;
  zonas: number | null;
}) {
  const t = useT();
  /* Cifras reales del catálogo y los tres cursos mejor calificados (con reseñas y portada). */
  const gratuitos = cursos.filter((c) => c.price === 0).length;
  const lecciones = cursos.reduce((n, c) => n + Math.max(0, c.lessons - 1), 0);
  const destacados = cursos
    .filter((c) => c.img && c.reviews > 0)
    .sort((a, b) => b.rating - a.rating || b.reviews - a.reviews)
    .slice(0, 3);
  return (
    <section className="sec sec-alt hx-sec">
      <div className="wrap">
        <div className="hx-head">
          <div>
            <span className="eyebrow">{t("Para el médico veterinario")}</span>
            <h2 className="h-lg">{t("Lo que encuentras aquí")}</h2>
          </div>
          <p className="lead">
            {t(
              "Capacitación, certificados y servicios para tu práctica diaria, en un mismo lugar.",
            )}
          </p>
        </div>

        <div className="hx-grid">
          <Link className="hx hx-academia rv" to="/academia">
            <div className="hx-ac-top">
              <div>
                <span className="hx-ico">
                  <Icon name="graduation-cap" />
                </span>
                <h3>{t("Academia Kirón")}</h3>
                <p>
                  {t(
                    "Cursos, diplomados y webinars con certificado verificable por QR.",
                  )}
                </p>
              </div>
              <div className="hx-rating">
                <b>{rating ?? "–"}</b>
                <span className="hx-stars" aria-hidden="true">
                  {Array.from({ length: 5 }, (_, i) => (
                    <Icon key={i} name="star" />
                  ))}
                </span>
                <small>
                  {t("calificación promedio de los cursos con reseñas")}
                </small>
              </div>
            </div>
            {cursos.length ? (
              <dl className="hx-ac-cifras">
                <div>
                  <dt>{t("cursos y diplomados")}</dt>
                  <dd>{cursos.length}</dd>
                </div>
                <div>
                  <dt>{t("gratuitos")}</dt>
                  <dd>{gratuitos}</dd>
                </div>
                <div>
                  <dt>{t("lecciones")}</dt>
                  <dd>{lecciones}</dd>
                </div>
              </dl>
            ) : null}
            {destacados.length ? (
              <div className="hx-ac-lista">
                <small>{t("Mejor calificados")}</small>
                <ol>
                  {destacados.map((c, i) => (
                    <li key={c.slug}>
                      <span className="hx-ac-n">{i + 1}</span>
                      <span className="hx-ac-img">
                        <Portada src={c.img!} />
                      </span>
                      <span className="hx-ac-t">
                        <b>{c.title}</b>
                        <small>
                          <Icon name="star" /> {c.rating.toFixed(1)} ·{" "}
                          {c.reviews} {t("reseñas")}
                          {c.lessons > 1
                            ? ` · ${c.lessons - 1} ${t("lecciones")}`
                            : ""}
                        </small>
                      </span>
                      {c.price === 0 ? (
                        <span className="hx-ac-tag">{t("Gratuito")}</span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
            <Ir>Ver academia</Ir>
          </Link>

          {/* En escritorio no cuenta como caja (display:contents); en tablet y móvil es el carrusel de las demás tarjetas. */}
          <div className="hx-resto carril">
            <Link className="hx hx-webinar rv" to="/academia?tab=webinars">
              <span className="hx-ico">
                <Icon name="video" />
              </span>
              <h3>{t("Webinars en vivo")}</h3>
              <p>
                {t(
                  "Se transmiten dentro del sitio. Entras con tu cuenta, sin instalar nada.",
                )}
              </p>
              {webinar ? (
                <span className="hx-prox">
                  <span className="hx-fecha">
                    <b>{webinar.day}</b>
                    <small>{t(webinar.month).slice(0, 3)}</small>
                  </span>
                  <span className="hx-prox-t">
                    <small>{t("Próximo webinar")}</small>
                    <b>{webinar.title}</b>
                  </span>
                </span>
              ) : null}
              <Ir>Ver próximo webinar</Ir>
            </Link>

            <Link className="hx hx-reps rv" to="/representantes">
              <span className="hx-ico">
                <Icon name="map-pin" />
              </span>
              <h3>{t("Representantes")}</h3>
              <p>{t("El equipo de Kirón en tu zona.")}</p>
              {zonas !== null ? (
                <span className="hx-num">
                  <b>{zonas}</b> {t("zonas de representación")}
                </span>
              ) : null}
              <Ir>Ver representantes</Ir>
              <span className="hx-pins" aria-hidden="true">
                <Icon name="map-pin" />
                <Icon name="map-pin" />
                <Icon name="map-pin" />
              </span>
            </Link>

            <GatedLink role="mvz" to="/panel/club" className="hx hx-club rv">
              <span className="hx-ico">
                <Icon name="gift" />
              </span>
              <h3>{t("Club MVZ")}</h3>
              <p>
                {t(
                  "Puntos por capacitarte, canjeables por cursos y promociones.",
                )}
              </p>
              <Ir>Ver mis puntos</Ir>
            </GatedLink>

            <Link className="hx hx-verif rv" to={`/verificar/${SAMPLE_FOLIO}`}>
              <span className="hx-ico">
                <Icon name="qr-code" />
              </span>
              <h3>{t("Verificar certificado")}</h3>
              <p>
                {t("Cualquier certificado se valida con su folio o su QR.")}
              </p>
              <span className="hx-deco" aria-hidden="true">
                <Icon name="qr-code" />
              </span>
              <code className="hx-folio">
                {t("Folio")} {SAMPLE_FOLIO}
              </code>
              <Ir>Verificar</Ir>
            </Link>

            <Link className="hx hx-farma rv" to="/farmacovigilancia">
              <span className="hx-ico">
                <Icon name="shield-check" />
              </span>
              <h3>{t("Farmacovigilancia")}</h3>
              <p>
                {t("Reporta un evento adverso directo al área responsable.")}
              </p>
              <span className="hx-deco" aria-hidden="true">
                <Icon name="shield-check" />
              </span>
              <Ir>Hacer un reporte</Ir>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
