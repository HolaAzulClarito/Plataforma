/* Las dos secciones de webinars de la Academia (decisión del 08/12/2026):
   - Próximos: eventos publicados que no han terminado. En la Academia van en carrusel (ProximosCarrusel); aquí, la lista completa.
   - Anteriores: grabaciones en YouTube de webinars que ya concluyeron. Solo aparecen los que tienen su video y solo los ven
     usuarios con sesión iniciada (GET /api/me/grabaciones; el admin, GET /api/admin/grabaciones). */
import { useState } from "react";
import { Link } from "react-router";
import {
  coincideEspecie,
  ESPECIE_ETIQUETA,
  ESPECIES_WEBINAR,
  estadoWebinar,
  normalize,
  type EspecieWebinar,
  type WebinarGrabacion,
  type WebinarSummary,
} from "@kiron/shared";
import { ApiStatus, Icon } from "../../components";
import { Notice } from "../../components/ui";
import { useI18n, useT } from "../../i18n";
import { useApi } from "../../lib/api";
import { useSession } from "../../state/session";
import { requireSession } from "../auth";
import { Flyer } from "./Flyer";

const tituloDe = (w: WebinarSummary, lang: string) => (lang === "en" && w.tituloEn ? w.tituloEn : w.titulo);

/* ajustar: la portada toma la medida del flyer, sin recortarlo (página de próximos webinars).
   grabacion: la tarjeta lleva a la página del webinar, donde está el video (09/12/2026). */
function WebinarCard({ w, grabacion = false, ajustar = false }: { w: WebinarSummary; grabacion?: boolean; ajustar?: boolean }) {
  const t = useT();
  const { lang } = useI18n();
  const cuerpo = (
    <>
      <div className={ajustar && w.flyer ? "ccover tone-a ccover-ajustado" : "ccover tone-a"}>
        <div className="cbg" />
        <Icon name={grabacion ? "circle-play" : "video"} className="cico" />
        {w.flyer ? <Flyer className="cimg" src={w.flyer} alt="" ajustar={ajustar} onError={(e) => e.currentTarget.parentElement?.remove()} /> : null}
        <span className="ccat">{t(grabacion ? "Grabación" : "Webinar")}</span>
      </div>
      <div className="cbody">
        <h3>{tituloDe(w, lang)}</h3>
        <div className="cmeta">
          <span>
            <Icon name="user" /> {w.grado} {w.ponente}
          </span>
          <span>
            <Icon name="calendar" /> {w.fecha}
            {grabacion ? null : ` · ${w.hora} Hrs`}
          </span>
          {grabacion && (w.categoria || w.especie) ? (
            <span>
              <Icon name="layers" /> {[w.categoria, w.especie ? t(ESPECIE_ETIQUETA[w.especie]) : ""].filter(Boolean).join(" · ")}
            </span>
          ) : null}
        </div>
        <div className="price">
          <span className="free" style={{ color: "var(--web-blue)" }}>
            {t(grabacion ? "Ver grabación" : "Ver y registrarme")}
          </span>
        </div>
      </div>
    </>
  );
  return (
    <Link className="ccard rv" to={`/webinar/${w.slug}`}>
      {cuerpo}
    </Link>
  );
}

export const PROXIMOS_HREF = "/academia/webinars/proximos";
export const ANTERIORES_HREF = "/academia/webinars/anteriores";
/* Cuántos webinars muestra cada sección en la Academia; "Ver más" lleva a la página con todos. */
export const LIMITE_ACADEMIA = 3;

/* Búsqueda sin acentos por título (en los dos idiomas), ponente o categoría. */
const coincide = (w: WebinarSummary, q: string) =>
  !q || normalize(`${w.titulo} ${w.tituloEn} ${w.grado} ${w.ponente} ${w.categoria}`).includes(normalize(q));

const nombrePonente = (w: WebinarSummary) => `${w.grado} ${w.ponente}`.trim();
const unicos = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));

interface Filtros {
  categoria: string;
  ponente: string;
  especie: EspecieWebinar | "";
}
const SIN_FILTROS: Filtros = { categoria: "", ponente: "", especie: "" };

/* Filtros de Webinars anteriores (K-20): categoría y ponente salen de las grabaciones que hay; especie, de la lista fija. */
function BarraFiltros({ lista, filtros, onChange }: { lista: WebinarSummary[]; filtros: Filtros; onChange: (f: Filtros) => void }) {
  const t = useT();
  const categorias = unicos(lista.map((w) => w.categoria.trim()));
  const ponentes = unicos(lista.map(nombrePonente));
  const activos = filtros.categoria || filtros.ponente || filtros.especie;
  return (
    <div className="wf-filtros" role="group" aria-label={t("Filtrar grabaciones")}>
      <div className="form-row">
        <label className="l" htmlFor="wfCategoria">
          {t("Categoría")}
        </label>
        <select className="select" id="wfCategoria" value={filtros.categoria} onChange={(e) => onChange({ ...filtros, categoria: e.target.value })}>
          <option value="">{t("Todas")}</option>
          {categorias.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <div className="form-row">
        <label className="l" htmlFor="wfPonente">
          {t("Ponente")}
        </label>
        <select className="select" id="wfPonente" value={filtros.ponente} onChange={(e) => onChange({ ...filtros, ponente: e.target.value })}>
          <option value="">{t("Todos")}</option>
          {ponentes.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>
      <div className="form-row">
        <label className="l" htmlFor="wfEspecie">
          {t("Especie")}
        </label>
        <select
          className="select"
          id="wfEspecie"
          value={filtros.especie}
          onChange={(e) => onChange({ ...filtros, especie: e.target.value as Filtros["especie"] })}
        >
          <option value="">{t("Todas")}</option>
          {ESPECIES_WEBINAR.map((x) => (
            <option key={x} value={x}>
              {t(ESPECIE_ETIQUETA[x])}
            </option>
          ))}
        </select>
      </div>
      {activos ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(SIN_FILTROS)}>
          <Icon name="x" /> {t("Quitar filtros")}
        </button>
      ) : null}
    </div>
  );
}

export function VerMas({ to, label }: { to: string; label: string }) {
  const t = useT();
  return (
    <div style={{ textAlign: "center", marginTop: 24 }}>
      <Link className="btn btn-ghost" to={to}>
        {t(label)} <Icon name="arrow-right" />
      </Link>
    </div>
  );
}

/* Eventos publicados que no han terminado, del más cercano al más lejano (página "Ver más"; la Academia usa el carrusel). */
export function ProximosWebinars({ busqueda = "" }: { busqueda?: string }) {
  const t = useT();
  const list = useApi<WebinarSummary[]>("/api/webinars");
  const ahora = Date.now();
  if (!list.data) return <ApiStatus loading={list.loading} error={list.error} onRetry={list.refetch} />;
  const todos = list.data
    .filter((w) => ["programado", "en_vivo"].includes(estadoWebinar(w, ahora)))
    .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  const visibles = todos.filter((w) => coincide(w, busqueda));
  if (!todos.length) return <Notice>{t("Por ahora no hay webinars próximos. Te avisaremos cuando se publique el siguiente.")}</Notice>;
  if (!visibles.length) return <Notice>{t("Ningún webinar coincide con tu búsqueda.")}</Notice>;
  return (
    <div className="grid-p three">
      {visibles.map((w) => (
        <WebinarCard key={w.slug} w={w} ajustar />
      ))}
    </div>
  );
}

function ListaGrabaciones({ limite, busqueda = "", admin = false }: { limite?: number; busqueda?: string; admin?: boolean }) {
  const t = useT();
  const list = useApi<WebinarGrabacion[]>(admin ? "/api/admin/grabaciones" : "/api/me/grabaciones");
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS);
  if (!list.data) return <ApiStatus loading={list.loading} error={list.error} onRetry={list.refetch} />;
  if (!list.data.length) return <Notice>{t("Todavía no hay grabaciones. Aquí aparecerán los webinars anteriores en cuanto se suba su video.")}</Notice>;
  const visibles = limite
    ? list.data.slice(0, limite)
    : list.data.filter(
        (w) =>
          coincide(w, busqueda) &&
          (!filtros.categoria || w.categoria.trim() === filtros.categoria) &&
          (!filtros.ponente || nombrePonente(w) === filtros.ponente) &&
          coincideEspecie(w.especie, filtros.especie),
      );
  return (
    <>
      {limite ? null : <BarraFiltros lista={list.data} filtros={filtros} onChange={setFiltros} />}
      {visibles.length ? (
        <div className="grid-p three">
          {visibles.map((w) => (
            <WebinarCard key={w.slug} w={w} grabacion />
          ))}
        </div>
      ) : (
        <Notice>{t("Ningún webinar coincide con tu búsqueda.")}</Notice>
      )}
    </>
  );
}

/* Grabaciones: cualquiera con sesión iniciada, médico o admin (09/12/2026). */
export function GrabacionesWebinars({ limite, busqueda }: { limite?: number; busqueda?: string }) {
  const t = useT();
  const { role } = useSession();
  if (role)
    return (
      <>
        <ListaGrabaciones limite={limite} busqueda={busqueda} admin={role === "admin"} />
        {limite ? <VerMas to={ANTERIORES_HREF} label="Ver más grabaciones" /> : null}
      </>
    );
  return (
    <div className="panel wl-box">
      <Icon name="lock" />
      <div>
        <h3>{t("Grabaciones disponibles con sesión iniciada")}</h3>
        <p className="sub">{t("Inicia sesión o crea tu cuenta para ver los webinars anteriores.")}</p>
        <button className="btn btn-primary" type="button" onClick={() => requireSession("mvz", () => undefined)}>
          <Icon name="user" /> {t("Iniciar sesión")}
        </button>
      </div>
    </div>
  );
}
