/* /academia (academia() del demo): pestañas Todo, Cursos, Diplomados y Webinars; ?sec=grabaciones baja a la sección. */
import { useEffect } from "react";
import { Link, useSearchParams } from "react-router";
import type { Course, Enrollment, NextWebinar as NextWebinarData } from "@kiron/shared";
import { ApiStatus, CourseCard, PageHead } from "../../components";
import { Notice } from "../../components/ui";
import { useT } from "../../i18n";
import { useApi } from "../../lib/api";
import { cx } from "../../lib/cx";
import { scrollToId } from "../../lib/motion";
import { useSession } from "../../state/session";
import { AC_TABS } from "../../app/links";
import { ProximosCarrusel } from "../webinars/ProximosCarrusel";
import { GrabacionesWebinars, LIMITE_ACADEMIA, PROXIMOS_HREF, VerMas } from "../webinars/Secciones";

type AcTab = (typeof AC_TABS)[number][0];

const SIN_WEBINARS = "No hay webinars programados";

/* Inscripciones del médico (solo con rol mvz; el administrador no tiene /api/me). */
export function useMyEnrollments() {
  const { role } = useSession();
  return useApi<Enrollment[]>(role === "mvz" ? "/api/me/inscripciones" : null);
}

export { CourseCard };

function CourseGrid({ list, mine }: { list: Course[]; mine: Enrollment[] }) {
  return (
    <div className="grid-p three">
      {list.map((c) => (
        <CourseCard key={c.slug} c={c} enr={mine.find((e) => e.s === c.slug)} />
      ))}
    </div>
  );
}

export function AcademiaPage() {
  const t = useT();
  const [params] = useSearchParams();
  const raw = params.get("tab") ?? "";
  const tab: AcTab | "" = AC_TABS.some(([k]) => k === raw) ? (raw as AcTab) : "";
  const sec = params.get("sec");
  const cursos = useApi<Course[]>("/api/cursos");
  const webinar = useApi<NextWebinarData>("/api/webinars/proximo");
  const mine = useMyEnrollments().data ?? [];
  const list = cursos.data ?? [];
  const esDiplomado = (c: Course) => (c.tipo ? c.tipo === "Diplomado" : Boolean(c.price));
  const dipl = list.filter(esDiplomado);
  const free = list.filter((c) => !esDiplomado(c));
  /* Sin webinars programados la API responde 404: la sección muestra un aviso, no un error. */
  const sinProximos = webinar.error === SIN_WEBINARS;
  const ready = !!cursos.data && (!!webinar.data || !!webinar.error);

  /* Como el demo: con ?sec= baja a la sección cuando ya se pintó. */
  useEffect(() => {
    if (!sec || !ready) return;
    const id = setTimeout(() => scrollToId(sec), 120);
    return () => clearTimeout(id);
  }, [sec, ready]);

  const status = <ApiStatus loading={cursos.loading && !cursos.data} error={cursos.error} onRetry={cursos.refetch} />;

  const sDipl = (
    <section className="sec sec-alt" id="diplomados" key="d">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <span className="eyebrow">{t("Diplomados")}</span>
            <h2 className="h-lg">{t("Diplomados por bloques, con examen y certificado")}</h2>
          </div>
        </div>
        {status}
        <CourseGrid list={dipl} mine={mine} />
      </div>
    </section>
  );
  const sCur = (
    /* Con una sola pestaña, las tres secciones van en gris como el encabezado; en "Todo" se alternan (17/12/2026). */
    <section className={cx("sec", tab && "sec-alt")} id="cursos" key="c">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <span className="eyebrow">{t("Cursos")}</span>
            <h2 className="h-lg">{t("Cursos para aprender a tu ritmo")}</h2>
          </div>
        </div>
        {tab === "cursos" ? status : null}
        <CourseGrid list={free} mine={mine} />
      </div>
    </section>
  );
  const sWeb = (
    <section className="sec sec-alt" id="webinars" key="w">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <span className="eyebrow">{t("Webinars")}</span>
            <h2 className="h-lg">{t("Próximos webinars")}</h2>
          </div>
        </div>
        {sinProximos ? (
          <Notice>{t("Por ahora no hay webinars próximos. Te avisaremos cuando se publique el siguiente.")}</Notice>
        ) : (
          <ApiStatus loading={webinar.loading && !webinar.data} error={webinar.error} onRetry={webinar.refetch} />
        )}
        {webinar.data ? <ProximosCarrusel respaldo={webinar.data} /> : null}
        <VerMas to={PROXIMOS_HREF} label="Ver más webinars próximos" />
        <div className="sec-head" id="grabaciones" style={{ marginTop: 56 }}>
          <div>
            <span className="eyebrow">{t("Grabaciones")}</span>
            <h2 className="h-md" style={{ marginTop: 12 }}>
              {t("Webinars anteriores")}
            </h2>
            <p className="lead">{t("Disponibles con sesión iniciada.")}</p>
          </div>
        </div>
        <GrabacionesWebinars limite={LIMITE_ACADEMIA} />
      </div>
    </section>
  );

  return (
    <>
      <PageHead
        eyebrow="Academia Kirón"
        title="Educación continua para el médico veterinario"
        lead="Diplomados, cursos y webinars en vivo con certificado verificable. Todo en tu cuenta, desde el celular o la computadora."
      />
      {/* Las píldoras van sobre el mismo gris del encabezado (17/12/2026). */}
      <div className="ac-tabs-fondo">
        <div className="wrap" style={{ paddingTop: 28 }}>
          <nav className="atabs ac-tabs" aria-label={t("Secciones de la academia")}>
            <Link className={tab ? undefined : "on"} to="/academia" aria-current={tab ? undefined : "page"}>
              {t("Todo")}
            </Link>
            {AC_TABS.map(([k, label]) => (
              <Link key={k} className={tab === k ? "on" : undefined} to={`/academia?tab=${k}`} aria-current={tab === k ? "page" : undefined}>
                {t(label)}
              </Link>
            ))}
          </nav>
        </div>
      </div>
      {tab === "diplomados" ? sDipl : tab === "cursos" ? sCur : tab === "webinars" ? sWeb : [sDipl, sCur, sWeb]}
    </>
  );
}
