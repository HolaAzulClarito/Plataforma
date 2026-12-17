/* /productos: catálogo con filtro por clasificación, búsqueda sin acentos, orden y conteo anunciado (productos()).
   Paginado de 24 en 24 (17/12/2026): al cambiar clasificación, búsqueda u orden vuelve a la página 1. */
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { ApiStatus, PageHead } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { ProductCard } from "../../components/ProductCard";
import { useT } from "../../i18n";
import { ALL, catsConProductos, countByCat, filterFromParams, filterProducts, resultParts, type CatalogFilter, type CatalogSort } from "./catalog";
import { useCategorias, useProductos } from "./data";

/* Último filtro usado en la sesión (el demo lo guardaba en su estado S). */
let lastFilter: CatalogFilter = { cat: ALL, q: "", sort: "rel" };

const CATALOGO_PDF = "/docs/Catalogo_de_Productos_Kiron_2026.pdf";
export const POR_PAGINA = 24;

export function Catalogo() {
  const { search } = useLocation();
  /* key = query string: si cambian ?cat / ?q / ?focus, el filtro se reinicia desde la URL. */
  return <CatalogoView key={search} />;
}

function CatalogoView() {
  const t = useT();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const productos = useProductos();
  const categorias = useCategorias();
  const [filter, setFilter] = useState<CatalogFilter>(() => filterFromParams(params, lastFilter));
  const [draft, setDraft] = useState(filter.q);
  const inputRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    lastFilter = filter;
  }, [filter]);

  useEffect(() => {
    const active = chipsRef.current?.querySelector<HTMLElement>("label:has(input:checked)");
    active?.scrollIntoView?.({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [filter.cat]);

  useEffect(() => {
    if (!params.has("focus")) return;
    const id = setTimeout(() => inputRef.current?.focus(), 200);
    return () => clearTimeout(id);
  }, [params]);

  const deferredQ = useDeferredValue(filter.q);
  const all = useMemo(() => productos.data ?? [], [productos.data]);
  const list = useMemo(() => filterProducts(all, { ...filter, q: deferredQ }), [all, filter, deferredQ]);
  const cats = [ALL, ...(productos.data ? catsConProductos(categorias.data ?? [], all) : (categorias.data ?? []))];
  const parts = resultParts(list.length, filter.q, filter.cat);
  /* La página se guarda junto con el filtro que la produjo: si el filtro cambia, se vuelve a la 1 sin un efecto. */
  const clave = `${filter.cat}|${deferredQ}|${filter.sort}`;
  const [pag, setPag] = useState({ clave, n: 1 });
  const paginas = Math.max(1, Math.ceil(list.length / POR_PAGINA));
  const pagina = pag.clave === clave ? Math.min(pag.n, paginas) : 1;
  const visibles = list.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const metaRef = useRef<HTMLDivElement>(null);
  const irA = (n: number) => {
    setPag({ clave, n });
    metaRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  };

  const clear = () => {
    lastFilter = { ...filter, cat: ALL, q: "" };
    setFilter(lastFilter);
    setDraft("");
    navigate("/productos?focus=1");
  };

  return (
    <>
      <PageHead eyebrow="Catálogo" title="Nuestros productos" lead="Busca por nombre o clasificación." />
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap catalog">
          <aside className="filters" aria-label={t("Filtros")}>
            <h4 id="cat-h">{t("Clasificación")}</h4>
            <div ref={chipsRef} role="radiogroup" aria-labelledby="cat-h">
              {cats.map((c) => (
                <label key={c}>
                  <input
                    type="radio"
                    name="cat"
                    value={c}
                    checked={filter.cat === c}
                    onChange={() => setFilter((f) => ({ ...f, cat: c }))}
                  />{" "}
                  <span>{t(c)}</span>
                  <span className="count">{countByCat(all, c)}</span>
                </label>
              ))}
            </div>
          </aside>
          <div>
            <div className="catalog-banner" role="region" aria-label={t("Descarga nuestra guía digital")}>
              <img className="catalog-banner-bg" src="/img/catalogo-kiron-2026.png" alt="" loading="eager" />
              <div className="catalog-banner-overlay">
                <h2>{t("Descarga nuestra guía digital")}</h2>
                <div className="catalog-banner-actions">
                  <a className="btn catalog-banner-btn-primary" href={CATALOGO_PDF} download="Catalogo_de_Productos_Kiron_2026.pdf">
                    {t("Guía digital")} <Icon name="download" />
                  </a>
                  <a className="btn catalog-banner-btn-ghost" href={CATALOGO_PDF} target="_blank" rel="noopener noreferrer">
                    {t("Ver en línea")} <Icon name="external-link" />
                  </a>
                </div>
              </div>
            </div>
            <form
              className="search-big"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                setFilter((f) => ({ ...f, q: draft.trim() }));
              }}
            >
              <Icon name="search" />
              <input
                ref={inputRef}
                id="q"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setFilter((f) => ({ ...f, q: e.target.value }));
                }}
                placeholder={t("Ej. Kir-Anthel, Vibix, oftálmicos")}
                aria-label={t("Buscar productos")}
                autoComplete="off"
              />
              {filter.q ? (
                <button type="button" className="clear-x" aria-label={t("Limpiar búsqueda")} onClick={clear}>
                  <Icon name="x" />
                </button>
              ) : null}
              <button className="btn btn-primary btn-sm" style={{ borderRadius: 50 }} type="submit">
                {t("Buscar")}
              </button>
            </form>
            <div className="result-meta" ref={metaRef}>
              <div className="result-meta-left">
                <span id="rcount" aria-live="polite">
                  {productos.data ? (
                    <>
                      {t(parts.count)}
                      {parts.query ? (
                        <>
                          {" "}
                          {t("para")} “{parts.query}”
                        </>
                      ) : null}
                      {parts.inCat ? (
                        <>
                          {" "}
                          {t("en")} {t(parts.inCat)}
                        </>
                      ) : null}
                    </>
                  ) : null}
                </span>
                {filter.cat !== ALL ? (
                  <button
                    type="button"
                    className="cat-active-chip"
                    onClick={() => setFilter((f) => ({ ...f, cat: ALL }))}
                    aria-label={`${t("Quitar filtro")} · ${t(filter.cat)}`}
                  >
                    {t(filter.cat)} <Icon name="x" />
                  </button>
                ) : null}
              </div>
              <label className="sortsel">
                {t("Ordenar por")}{" "}
                <select id="sort" value={filter.sort} onChange={(e) => setFilter((f) => ({ ...f, sort: e.target.value as CatalogSort }))}>
                  <option value="rel">{t("Relevancia")}</option>
                  <option value="az">{t("Nombre A-Z")}</option>
                  <option value="new">{t("Novedades primero")}</option>
                </select>
              </label>
            </div>
            <ApiStatus loading={productos.loading && !productos.data} error={productos.error} onRetry={productos.refetch} />
            <div className="grid-p three" id="pgrid">
              {productos.data && list.length === 0 ? (
                <div className="empty" style={{ gridColumn: "1/-1" }}>
                  <Icon name="search" />
                  <p style={{ marginTop: 8 }}>
                    {t("No encontramos productos con ese criterio. Prueba con otro nombre o")}{" "}
                    <Link
                      to="/productos"
                      onClick={(e) => {
                        e.preventDefault();
                        clear();
                      }}
                    >
                      {t("limpia los filtros")}
                    </Link>
                    .
                  </p>
                </div>
              ) : (
                visibles.map((p) => <ProductCard key={p.slug} product={p} />)
              )}
            </div>
            {paginas > 1 ? <Paginacion pagina={pagina} paginas={paginas} total={list.length} onIr={irA} /> : null}
          </div>
        </div>
      </section>
    </>
  );
}

/* Números de página: todos si son pocos; con muchos, la primera, la última y las vecinas de la actual con "…". */
export function numerosDePagina(pagina: number, paginas: number): Array<number | "…"> {
  if (paginas <= 7) return Array.from({ length: paginas }, (_, i) => i + 1);
  const set = new Set([1, paginas, pagina - 1, pagina, pagina + 1].filter((n) => n >= 1 && n <= paginas));
  const orden = [...set].sort((a, b) => a - b);
  const out: Array<number | "…"> = [];
  orden.forEach((n, i) => {
    const prev = orden[i - 1];
    if (prev !== undefined && n - prev > 1) out.push("…");
    out.push(n);
  });
  return out;
}

function Paginacion({ pagina, paginas, total, onIr }: { pagina: number; paginas: number; total: number; onIr: (n: number) => void }) {
  const t = useT();
  const desde = (pagina - 1) * POR_PAGINA + 1;
  const hasta = Math.min(pagina * POR_PAGINA, total);
  return (
    <nav className="cat-pag" aria-label={t("Páginas de productos")}>
      <span className="cat-pag-info">
        {t("Mostrando {a}–{b} de {total}").replace("{a}", String(desde)).replace("{b}", String(hasta)).replace("{total}", String(total))}
      </span>
      <div className="cat-pag-btns">
        <button type="button" className="cat-pag-flecha" disabled={pagina <= 1} onClick={() => onIr(pagina - 1)} aria-label={t("Anterior")}>
          <Icon name="chevron-left" />
        </button>
        {numerosDePagina(pagina, paginas).map((n, i) =>
          n === "…" ? (
            <span key={`e${i}`} className="cat-pag-gap" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              className={n === pagina ? "on" : undefined}
              aria-current={n === pagina ? "page" : undefined}
              aria-label={t(`Página ${n}`)}
              onClick={() => onIr(n)}
            >
              {n}
            </button>
          ),
        )}
        <button type="button" className="cat-pag-flecha" disabled={pagina >= paginas} onClick={() => onIr(pagina + 1)} aria-label={t("Siguiente")}>
          <Icon name="chevron-right" />
        </button>
      </div>
    </nav>
  );
}
