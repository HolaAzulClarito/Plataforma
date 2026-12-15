/* Inicio: carrusel de banners, buscador, "Tu panel", destacados, categorías, cursos, próximo webinar, "Lo que encuentras aquí",
   presencia internacional (con el carrusel de banderas) y CTA. Las secciones "Tu panel" y "Lo que encuentras aquí" viven en HomeSecciones.tsx. */
import { useState } from "react";
import { Link } from "react-router";
import { averageRating } from "@kiron/shared";
import { CourseCard } from "../../components/CourseCard";
import { Icon } from "../../components/Icon";
import { ProductCard } from "../../components/ProductCard";
import { ApiStatus, ExtLink } from "../../components/ui";
import { useT } from "../../i18n";
import { NextWebinar } from "../webinars";
import { LINKS } from "../../app/links";
import { useBanners, useCategorias, useCursos, usePaises, useProductos, useRepresentantes, useWebinarProximo } from "./data";
import { BannerHero, BannerHold } from "./BannerHero";
import { Banderas } from "./Banderas";
import { BuscadorInicio, ExploraSeccion, PanelSeccion } from "./HomeSecciones";

export function Home() {
  const t = useT();
  const productos = useProductos();
  const categorias = useCategorias();
  const paises = usePaises();
  const cursos = useCursos();
  const reps = useRepresentantes();
  const webinar = useWebinarProximo();
  const banners = useBanners();
  const [coursePage, setCoursePage] = useState(0);

  const all = productos.data ?? [];
  const allCourses = cursos.data ?? [];
  const PAGE_SIZE = 12;
  const coursePages = Math.max(1, Math.ceil(allCourses.length / PAGE_SIZE));
  const safeCoursePage = Math.min(coursePage, coursePages - 1);
  const visibleCourses = allCourses.slice(safeCoursePage * PAGE_SIZE, (safeCoursePage + 1) * PAGE_SIZE);
  const featured = all.filter((p) => p.featured);
  const avg = cursos.data ? averageRating(cursos.data) : null;
  const activos = paises.data?.activos ?? [];
  const soon = paises.data?.proximamente ?? [];

  return (
    <>
      {/* El inicio abre con el carrusel de banners y, debajo, el buscador con sus píldoras (15/12/2026). Sin banners publicados queda solo el buscador. */}
      {banners.data?.length ? <BannerHero banners={banners.data} /> : banners.data === undefined && !banners.error ? <BannerHold /> : null}
      <BuscadorInicio />

      <PanelSeccion />

      <section className="sec sec-alt">
        <div className="wrap">
          <div className="sec-head">
            <div>
              <span className="eyebrow">{t("Catálogo")}</span>
              <h2 className="h-lg">{t("Productos destacados")}</h2>
              <p className="lead">{t("Cada producto con su clasificación y su ficha técnica para médicos registrados.")}</p>
            </div>
            <Link className="btn btn-ghost sec-mas" to="/productos">
              {t("Ver más productos")} <Icon name="arrow-right" />
            </Link>
          </div>
          <ApiStatus loading={productos.loading && !productos.data} error={productos.error} onRetry={productos.refetch} />
          {/* En tablet y móvil la rejilla pasa a carrusel con seis productos como máximo y el botón "Ver más" abajo. */}
          <div className="grid-p carril lim6">
            {featured.map((p) => (
              <ProductCard key={p.slug} product={p} />
            ))}
          </div>
          <Link className="btn btn-primary carril-mas" to="/productos">
            {t("Ver más productos")} <Icon name="arrow-right" />
          </Link>
          <div className="cat-strip cat-carril" style={{ marginTop: 36 }}>
            {(categorias.data ?? []).map((c) => (
              <Link key={c} className="cat-pill rv" to={`/productos?cat=${encodeURIComponent(c)}`}>
                {t(c)}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <div>
              <span className="eyebrow">{t("Academia")}</span>
              <h2 className="h-lg">{t("Cursos y diplomados")}</h2>
            </div>
            <Link className="btn btn-ghost sec-mas" to="/academia">
              {t("Ver academia")} <Icon name="arrow-right" />
            </Link>
          </div>
          <ApiStatus loading={cursos.loading && !cursos.data} error={cursos.error} onRetry={cursos.refetch} />
          <div className="grid-p three carril lim6">
            {visibleCourses.map((c) => (
              <CourseCard key={c.slug} c={c} />
            ))}
          </div>
          <Link className="btn btn-primary carril-mas" to="/academia?tab=cursos">
            {t("Ver más cursos")} <Icon name="arrow-right" />
          </Link>
          {coursePages > 1 ? (
            <div className="pills cursos-pag" role="group" aria-label={t("Páginas de cursos")} style={{ marginTop: 28, justifyContent: "center" }}>
              {Array.from({ length: coursePages }, (_, idx) => (
                <button key={idx} type="button" className={safeCoursePage === idx ? "on" : ""} aria-pressed={safeCoursePage === idx} onClick={() => setCoursePage(idx)}>
                  {t(`Página ${idx + 1}`)}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <div>
              <span className="eyebrow">{t("Academia")}</span>
              <h2 className="h-lg">{t("Participa en nuestros webinars")}</h2>
            </div>
            <Link className="btn btn-ghost" to="/academia?tab=webinars">
              {t("Ver webinars")} <Icon name="arrow-right" />
            </Link>
          </div>
          <ApiStatus loading={webinar.loading && !webinar.data} error={webinar.error} onRetry={webinar.refetch} />
          {webinar.data ? <NextWebinar webinar={webinar.data} /> : null}
        </div>
      </section>

      <ExploraSeccion rating={avg} cursos={allCourses} webinar={webinar.data} zonas={reps.data ? reps.data.zonas.length : null} />

      <section className="sec sec-dark intl" id="intl">
        <div className="wrap split">
          <div>
            <span className="eyebrow light">{t("Presencia internacional")}</span>
            <h2 className="h-lg" style={{ marginTop: 16 }}>
              {paises.data ? t(`Presencia en ${activos.length} países`) : t("Presencia internacional")}
            </h2>
            <p className="lead" style={{ color: "#E5E5E5", marginTop: 16 }}>
              {t("México, Centroamérica, Sudamérica, Medio Oriente y África occidental.")}
              {soon.length ? (
                <>
                  {" "}
                  {t("Próximamente")} {soon.map((c) => t(c)).join(` ${t("y")} `)}.
                </>
              ) : null}
            </p>
          </div>
          <aside className="contacto rv" aria-labelledby="contactoT">
            <h2 id="contactoT">{t("¿Hablamos?")}</h2>
            <p>{t("Escríbenos o llámanos. Te atiende el equipo de Kirón.")}</p>
            <ul>
              <li>
                <ExtLink href={LINKS.wa} className="contacto-op wa">
                  <span className="contacto-i">
                    <Icon name="whatsapp" />
                  </span>
                  <span className="contacto-t">
                    <small>{t("WhatsApp")}</small>
                    <b>{LINKS.waLabel}</b>
                  </span>
                  <Icon name="arrow-right" />
                </ExtLink>
              </li>
              <li>
                <a className="contacto-op" href={LINKS.tel}>
                  <span className="contacto-i">
                    <Icon name="phone" />
                  </span>
                  <span className="contacto-t">
                    <small>{t("Teléfono")}</small>
                    <b>{LINKS.telLabel}</b>
                  </span>
                  <Icon name="arrow-right" />
                </a>
              </li>
            </ul>
          </aside>
        </div>
        <Banderas paises={activos} />
      </section>
    </>
  );
}
