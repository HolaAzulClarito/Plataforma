/* Secciones del inicio rediseñadas (15/12/2026): buscador bajo los banners, "Tu panel" y "Lo que encuentras aquí".
   - Buscador: el de siempre (APP.search) con sus cuatro píldoras; manda al catálogo con ?q=.
   - Tu panel: bloque verde oscuro con los cuatro beneficios numerados y una vista del panel del médico (decorativa, sin
     cifras inventadas: solo datos reales o etiquetas neutras).
   - Lo que encuentras aquí: mosaico con datos reales (calificación, cifras y cursos mejor calificados de la academia, fecha del próximo
     webinar, zonas de representación). */
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { DEMO_USER, type Course, type NextWebinar as NextWebinarData } from "@kiron/shared";
import { Icon, type IconName } from "../../components/Icon";
import { useT } from "../../i18n";
import { esAuthReal } from "../../lib/authMode";
import { useNow } from "../../lib/time";
import { useCuenta } from "../../state/cuenta";
import { SAMPLE_FOLIO } from "../../app/links";
import { GatedLink } from "../auth";
import { webinarIsPast } from "../webinars";

/* ---------- Buscador ---------- */

const CHIPS = ["Oftálmicos", "Cardiológicos", "Endoparasiticidas", "Biológicos"];

export function BuscadorInicio() {
  const t = useT();
  const navigate = useNavigate();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    navigate("/productos?q=" + encodeURIComponent(q));
  };
  return (
    <div className="hero-find hf-inicio">
      <div className="wrap">
        <form className="hero-search" role="search" onSubmit={onSubmit}>
          <Icon name="search" />
          <input name="q" placeholder={t("Busca por producto o clasificación")} aria-label={t("Busca por producto o clasificación")} />
          <button className="btn btn-accent" type="submit">
            {t("Buscar")}
          </button>
        </form>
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
          <p className="lead">{t("Capacitación, certificados y servicios para tu práctica diaria, en un mismo lugar.")}</p>
        </div>

        <div className="hx-grid">
          <Link className="hx hx-academia rv" to="/academia">
            <div className="hx-ac-top">
              <div>
                <span className="hx-ico">
                  <Icon name="graduation-cap" />
                </span>
                <h3>{t("Academia Kirón")}</h3>
                <p>{t("Cursos, diplomados y webinars con certificado verificable por QR.")}</p>
              </div>
              <div className="hx-rating">
                <b>{rating ?? "–"}</b>
                <span className="hx-stars" aria-hidden="true">
                  {Array.from({ length: 5 }, (_, i) => (
                    <Icon key={i} name="star" />
                  ))}
                </span>
                <small>{t("calificación promedio de los cursos con reseñas")}</small>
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
                          <Icon name="star" /> {c.rating.toFixed(1)} · {c.reviews} {t("reseñas")}
                          {c.lessons > 1 ? ` · ${c.lessons - 1} ${t("lecciones")}` : ""}
                        </small>
                      </span>
                      {c.price === 0 ? <span className="hx-ac-tag">{t("Gratuito")}</span> : null}
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
            <Ir>Ver academia</Ir>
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
