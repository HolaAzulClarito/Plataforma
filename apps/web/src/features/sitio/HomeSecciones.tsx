/* Secciones del inicio rediseñadas (15/12/2026): buscador bajo los banners, "Tu panel" y "Lo que encuentras aquí".
   - Buscador: el de siempre (APP.search) con sus cuatro píldoras; manda al catálogo con ?q=.
   - Tu panel: bloque verde oscuro con los cuatro beneficios numerados y una vista del panel del médico (decorativa, sin
     cifras inventadas: solo datos reales o etiquetas neutras).
   - Lo que encuentras aquí: mosaico con datos reales (calificación y portadas de la academia, fecha del próximo
     webinar, zonas de representación). */
import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router";
import { DEMO_USER, type Course, type NextWebinar as NextWebinarData, type Product } from "@kiron/shared";
import { Icon, type IconName } from "../../components/Icon";
import { useT } from "../../i18n";
import { useApi } from "../../lib/api";
import { esAuthReal } from "../../lib/authMode";
import { useNow } from "../../lib/time";
import { useCuenta } from "../../state/cuenta";
import { SAMPLE_FOLIO } from "../../app/links";
import { GatedLink } from "../auth";
import { webinarIsPast } from "../webinars";
import { ALL, filterProducts } from "./catalog";

/* ---------- Buscador ---------- */

const CHIPS = ["Oftálmicos", "Cardiológicos", "Endoparasiticidas", "Biológicos"];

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
            ) : null}
            <button className="btn btn-accent" type="submit">
              {t("Buscar")}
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
          {CHIPS.map((c) => (
            <Link key={c} to={`/productos?q=${encodeURIComponent(c)}`}>
              {t(c)}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Tu panel ---------- */

const BENEFICIOS: Array<{ to: string; icon: IconName; title: string; text: string; gated?: boolean }> = [
  { to: "/academia?tab=webinars", icon: "video", title: "Webinars en vivo dentro del sitio", text: "Se entra con un clic desde el panel, sin instalar nada. La asistencia queda registrada." },
  { to: "/academia?tab=cursos", icon: "graduation-cap", title: "Cursos y diplomados", text: "Tu avance se guarda en cualquier dispositivo. Ves tus calificaciones y los intentos de cada examen." },
  { to: "/panel/constancias", icon: "award", title: "Todos tus certificados", text: "De cursos, diplomados y webinars. Se quedan en tu cuenta y las descargas cuando quieras.", gated: true },
  { to: "/panel/club", icon: "gift", title: "Club de puntos", text: "Puntos por capacitarse, canjeables por cursos y promociones.", gated: true },
];

export function PanelSeccion({ webinar, points }: { webinar?: NextWebinarData; points: number | null }) {
  const t = useT();
  return (
    <section className="sec hp-panel-sec">
      <div className="wrap">
        <div className="hp-panel">
          <i className="hp-glow" aria-hidden="true" />
          <div className="hp-panel-copy">
            <span className="hp-chip rv">{t("Nuevo · Academia Kirón")}</span>
            <h2 className="hp-h rv">
              {t("Todo tu aprendizaje,")} <em>{t("en una sola cuenta")}</em>
            </h2>
            <p className="hp-lead rv">
              {t("Entra con tu cuenta y encuentra todo en un solo lugar: lo que estás estudiando, tus calificaciones, tus certificados y los puntos que puedes canjear.")}
            </p>
            <ol className="hp-benef">
              {BENEFICIOS.map((b, i) => {
                const body = (
                  <>
                    <span className="hp-benef-n" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="hp-benef-i" aria-hidden="true">
                      <Icon name={b.icon} />
                    </span>
                    <b>{t(b.title)}</b>
                    <small>{t(b.text)}</small>
                  </>
                );
                return (
                  <li key={b.to} className="rv">
                    {b.gated ? (
                      <GatedLink role="mvz" to={b.to} className="hp-benef-a">
                        {body}
                      </GatedLink>
                    ) : (
                      <Link className="hp-benef-a" to={b.to}>
                        {body}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="hp-ctas rv">
              <GatedLink role="mvz" to="/panel" className="btn hp-btn-lima">
                {t("Ver mi panel")} <Icon name="arrow-right" />
              </GatedLink>
              <Link className="hp-link-claro" to="/academia">
                {t("Conoce la academia")} <Icon name="arrow-right" />
              </Link>
            </div>
          </div>
          <PanelVista webinar={webinar} points={points} />
        </div>
      </div>
    </section>
  );
}

/* Vista del panel del médico (decorativa). Sin cifras fijas: puntos solo si la cuenta los tiene. */
export function PanelVista({ webinar, points }: { webinar?: NextWebinarData; points: number | null }) {
  const t = useT();
  const now = useNow();
  const cuenta = useCuenta();
  const live = webinar && !webinarIsPast(webinar, now);
  /* Sesión real: el nombre de la cuenta si hay sesión, si no solo el saludo. Demo: la médica de ejemplo. */
  const nombre = esAuthReal() ? (cuenta.nombre?.trim().split(/\s+/)[0] ?? null) : DEMO_USER.name.replace("Laura ", "");
  return (
    <div className="hp-vista rv" aria-hidden="true">
      <div className="hp-win">
        <div className="hp-win-bar">
          <i />
          <i />
          <i />
          <span>kironmexico.com/mi-panel</span>
        </div>
        <div className="hp-win-body">
          <nav className="hp-side">
            <span className="on">
              <Icon name="layout-dashboard" />
            </span>
            <span>
              <Icon name="graduation-cap" />
            </span>
            <span>
              <Icon name="video" />
            </span>
            <span>
              <Icon name="award" />
            </span>
            <span>
              <Icon name="gift" />
            </span>
          </nav>
          <div className="hp-main">
            <p className="hp-hi">
              {t("Buenas tardes")}
              {nombre ? `, ${nombre}` : ""}
            </p>
            {webinar ? (
              <div className="hp-live">
                <span className="hp-live-b">
                  <i /> {live ? t("EN VIVO") : t("Webinar concluido")}
                </span>
                <b>{webinar.title}</b>
                <small>
                  {webinar.deg} {webinar.speaker}
                </small>
                <span className="hp-live-btn">
                  <Icon name="play" /> {live ? t("Entrar") : t("Ver grabaciones")}
                </span>
              </div>
            ) : null}
            <p className="hp-sub">{t("Tus cursos")}</p>
            <div className="hp-cursos">
              {[62, 34].map((w, i) => (
                <div key={i} className="hp-curso">
                  <span className="hp-curso-i">
                    <Icon name="book-open" />
                  </span>
                  <span className="hp-sk">
                    <i style={{ width: `${w + 20}%` }} />
                    <span className="hp-bar">
                      <i style={{ width: `${w}%` }} />
                    </span>
                  </span>
                </div>
              ))}
            </div>
            <div className="hp-mini">
              <div>
                <small>{t("Puntos")}</small>
                <b>{points !== null ? points.toLocaleString("es-MX") : t("Tu saldo")}</b>
              </div>
              <div>
                <small>{t("Certificados")}</small>
                <b>{t("Con folio y QR")}</b>
              </div>
            </div>
          </div>
        </div>
      </div>
      <span className="hp-float f1">
        <Icon name="circle-check" /> {t("Asistencia registrada")}
      </span>
      <span className="hp-float f2">
        <Icon name="qr-code" /> {t("Certificado listo")}
      </span>
    </div>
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
  return ok ? <img src={src} alt="" loading="lazy" onError={() => setOk(false)} /> : null;
}

export function ExploraSeccion({ rating, cursos, webinar, zonas }: { rating: string | null; cursos: Course[]; webinar?: NextWebinarData; zonas: number | null }) {
  const t = useT();
  const portadas = cursos.filter((c) => c.img).slice(0, 3);
  return (
    <section className="sec sec-alt hx-sec">
      <div className="wrap">
        <div className="hx-head">
          <div>
            <span className="eyebrow">{t("Para el médico veterinario")}</span>
            <h2 className="h-lg">{t("Lo que encuentras aquí")}</h2>
          </div>
          <p className="lead">{t("Capacitación, certificados y servicios para tu práctica diaria, en un mismo lugar.")}</p>
        </div>

        <div className="hx-grid">
          <Link className="hx hx-academia rv" to="/academia">
            <span className="hx-ico">
              <Icon name="graduation-cap" />
            </span>
            <h3>{t("Academia Kirón")}</h3>
            <p>{t("Cursos, diplomados y webinars con certificado verificable por QR.")}</p>
            <div className="hx-rating">
              <b>{rating ?? "–"}</b>
              <span>
                <span className="hx-stars" aria-hidden="true">
                  {Array.from({ length: 5 }, (_, i) => (
                    <Icon key={i} name="star" />
                  ))}
                </span>
                <small>{t("calificación promedio de los cursos con reseñas")}</small>
              </span>
            </div>
            <Ir>Ver academia</Ir>
            {portadas.length ? (
              <span className="hx-portadas" aria-hidden="true">
                {portadas.map((c) => (
                  <span key={c.slug}>
                    <Portada src={c.img!} />
                  </span>
                ))}
              </span>
            ) : null}
          </Link>

          <Link className="hx hx-webinar rv" to="/academia?tab=webinars">
            <span className="hx-ico">
              <Icon name="video" />
            </span>
            <h3>{t("Webinars en vivo")}</h3>
            <p>{t("Se transmiten dentro del sitio. Entras con tu cuenta, sin instalar nada.")}</p>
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
            <p>{t("Puntos por capacitarte, canjeables por cursos y promociones.")}</p>
            <Ir>Ver mis puntos</Ir>
          </GatedLink>

          <Link className="hx hx-verif rv" to={`/verificar/${SAMPLE_FOLIO}`}>
            <span className="hx-ico">
              <Icon name="qr-code" />
            </span>
            <h3>{t("Verificar certificado")}</h3>
            <p>{t("Cualquier certificado se valida con su folio o su QR.")}</p>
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
            <p>{t("Reporta un evento adverso directo al área responsable.")}</p>
            <span className="hx-deco" aria-hidden="true">
              <Icon name="shield-check" />
            </span>
            <Ir>Hacer un reporte</Ir>
          </Link>
        </div>
      </div>
    </section>
  );
}
