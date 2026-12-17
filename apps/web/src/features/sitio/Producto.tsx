/* /producto/:slug: ficha de producto (producto() del demo). Los hechos técnicos solo se muestran si el producto tiene
   registro (`reg`). Galería (principal + miniaturas), descripción corta y descripción completa administrables (ADR-009).
   Acciones: ficha técnica (pide sesión) y PDF por idioma. La pestaña "Videos" se retiró el 04/12/2026. */
import { useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { Link, useParams } from "react-router";
import { descBlocks, productGallery, type Product } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ProductCard, ProductImage } from "../../components/ProductCard";
import { ApiStatus } from "../../components/ui";
import { useI18n, useT } from "../../i18n";
import { useApi } from "../../lib/api";
import { openModal } from "../../state/modal";
import { useSession } from "../../state/session";
import { toast } from "../../state/toasts";
import { openLogin, requireSession } from "../auth";
import { useCategorias, useProducto } from "./data";
import { NotFound } from "./NotFound";

type PdfLang = "es" | "en";
interface TechSheetFile {
  name: string;
  url: string;
}
interface TechSheetsRes {
  configured: boolean;
  es: TechSheetFile | null;
  en: TechSheetFile | null;
}

/* APP.fichaPdf: abre el PDF/DOC real subido en Supabase Storage o muestra aviso de ejemplo. */
export function fichaPdf(lang: PdfLang, fileUrl?: string): void {
  if (fileUrl) {
    window.open(fileUrl, "_blank", "noopener,noreferrer");
    return;
  }
  toast(
    lang === "en"
      ? "Descarga de ejemplo. En la plataforma se baja el PDF aprobado en inglés."
      : "Descarga de ejemplo. En la plataforma se baja el PDF aprobado en español.",
  );
}

function KStage({ label }: { label: string }) {
  const t = useT();
  return (
    <div className="kstage">
      <span className="kplate">
        <img src="/img/kiron-logo.png" alt="Kirón" />
      </span>
      <span className="vlabel">{t(label)}</span>
    </div>
  );
}

function FichaModal({ sheets }: { sheets?: TechSheetsRes | null }) {
  const t = useT();
  const { lang } = useI18n();
  return (
    <div className="modal-b">
      <div className="kstage-wrap">
        <KStage label="PDF de ejemplo" />
      </div>
      <p style={{ fontSize: 14, color: "var(--muted)", marginTop: 14 }}>
        {t("La ficha técnica se publica como PDF, con el diseño de Kirón y aprobada por el área técnica. Elige el idioma.")}
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
        <button className={`btn ${lang === "en" ? "btn-ghost" : "btn-primary"}`} type="button" onClick={() => fichaPdf("es", sheets?.es?.url)}>
          <Icon name="download" /> {t("PDF en español")}
        </button>
        <button className={`btn ${lang === "en" ? "btn-primary" : "btn-ghost"}`} type="button" onClick={() => fichaPdf("en", sheets?.en?.url)}>
          <Icon name="download" /> {t("PDF en inglés")}
        </button>
      </div>
    </div>
  );
}

/* APP.fichaTecnica: pide sesión de médico y abre el modal con los PDF. */
export function fichaTecnica(p: Pick<Product, "name">, sheets?: TechSheetsRes | null): void {
  requireSession("mvz", () => openModal({ title: `Ficha técnica · ${p.name}`, size: "sm", content: <FichaModal sheets={sheets} /> }));
}

const TABS = ["Descripción", "Ficha técnica"] as const;

/* Descripción completa sin HTML: "## Título" como subtítulo y párrafos por línea en blanco. */
function Description({ text }: { text: string }) {
  const blocks = descBlocks(text);
  /* Agrupa cada encabezado ## con sus párrafos para pintarlo en tarjetas limpias y escaneables. */
  const groups: Array<{ heading?: string; paragraphs: string[] }> = [];
  for (const b of blocks) {
    if (b.kind === "h") {
      groups.push({ heading: b.text, paragraphs: [] });
    } else {
      if (!groups.length) groups.push({ paragraphs: [] });
      groups[groups.length - 1]!.paragraphs.push(b.text);
    }
  }
  return (
    <div className="pdesc">
      {groups.map((g, i) => (
        <section key={i} className={g.heading ? "pdesc-sec" : "pdesc-intro"}>
          {g.heading ? <h3>{g.heading}</h3> : null}
          {g.paragraphs.map((p, k) => (
            <p key={k}>{p}</p>
          ))}
        </section>
      ))}
    </div>
  );
}

/* Modal centrado con lupa / zoom interactivo al pasar el cursor (1x, 2x, 3x). */
export function ImageZoomModal({ src, name }: { src: string; name: string }) {
  const t = useT();
  const [zoom, setZoom] = useState<1 | 2 | 3>(2);
  const [hover, setHover] = useState(false);
  const [origin, setOrigin] = useState({ x: 50, y: 50 });

  const onMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100));
    setOrigin({ x, y });
  };

  return (
    <div className="modal-b zoom-modal">
      <div className="zoom-bar">
        <span className="zoom-hint">
          <Icon name="search" /> {t(zoom > 1 ? "Pasa el cursor sobre la imagen para hacer zoom" : "Zoom al pasar el cursor desactivado")}
        </span>
        <div className="zoom-levels" role="group" aria-label={t("Nivel de zoom")}>
          {([1, 2, 3] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={zoom === lvl ? "zoom-lvl on" : "zoom-lvl"}
              aria-pressed={zoom === lvl}
              onClick={() => setZoom(lvl)}
            >
              {lvl === 1 ? t("Normal") : `${lvl}×`}
            </button>
          ))}
        </div>
      </div>
      <div
        className={zoom > 1 ? "zoom-stage zoomable" : "zoom-stage"}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => {
          setHover(false);
          setOrigin({ x: 50, y: 50 });
        }}
        onMouseMove={onMove}
      >
        <img
          src={src}
          alt={name}
          style={{
            transformOrigin: `${origin.x}% ${origin.y}%`,
            transform: hover && zoom > 1 ? `scale(${zoom})` : "scale(1)",
          }}
        />
      </div>
    </div>
  );
}

/* Imagen principal grande con escenario de estudio, zoom y miniaturas cuando hay más de una foto. */
function Gallery({ p }: { p: Product }) {
  const t = useT();
  const photos = productGallery(p);
  const [i, setI] = useState(0);
  const current = photos[i] ?? p.img;
  return (
    <div className="pdp-media rv">
      <div className="pdp-gallery">
        <ProductImage key={current} product={{ name: p.name, img: current }} large />
        {current ? (
          <button
            type="button"
            className="pdp-zoom-btn"
            aria-label={`${t("Ver en grande")} · ${p.name}`}
            onClick={() => openModal({ title: p.name, size: "md", content: <ImageZoomModal src={current} name={p.name} /> })}
          >
            <Icon name="search" /> {t("Ampliar")}
          </button>
        ) : null}
      </div>
      {photos.length > 1 ? (
        <div className="pdp-thumbs" role="group" aria-label={t("Fotos del producto")}>
          {photos.map((src, k) => (
            <button key={src} type="button" className={k === i ? "on" : undefined} aria-pressed={k === i} aria-label={`${t("Foto")} ${k + 1}`} onClick={() => setI(k)}>
              <img src={src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Producto() {
  const { slug = "" } = useParams();
  const res = useProducto(slug);
  useCategorias();
  if (res.status === 404) return <NotFound />;
  if (!res.data)
    return (
      <div className="wrap" style={{ padding: "40px 32px" }}>
        <ApiStatus loading={res.loading} error={res.error} onRetry={res.refetch} />
      </div>
    );
  return <ProductoView key={slug} product={res.data.product} related={res.data.related} />;
}

function ProductoView({ product: p, related }: { product: Product; related: Product[] }) {
  const t = useT();
  const { lang } = useI18n();
  const { role } = useSession();
  const [tab, setTab] = useState(0);
  const sheets = useApi<TechSheetsRes>(`/productos/${encodeURIComponent(p.slug)}/fichas`);
  const full = !!p.reg;
  const catHref = p.cat ? `/productos?cat=${encodeURIComponent(p.cat)}` : "/productos";

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (tab + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
    setTab(next);
    document.getElementById(`ptab-${next}`)?.focus();
  };

  return (
    <>
      <div className="wrap">
        <nav className="crumbs" aria-label={t("Ruta")}>
          <Link to="/">{t("Inicio")}</Link>
          <Icon name="chevron-right" />
          <Link to="/productos">{t("Productos")}</Link>
          {p.cat ? (
            <>
              <Icon name="chevron-right" />
              <Link to={catHref}>{t(p.cat)}</Link>
            </>
          ) : null}
        </nav>
        <div className="pdp">
          <Gallery p={p} />
          <div className="pdp-info">
            <div className="pdp-badges">
              {p.isNew ? <span className="badge badge-new">{t("Nuevo")}</span> : null}
              {p.cat ? (
                <Link className="badge badge-soft" to={catHref}>
                  {t(p.cat)}
                </Link>
              ) : null}
              {p.sku ? <span className="pdp-sku">SKU: {p.sku}</span> : null}
            </div>
            <h1 className="rv">{p.name}</h1>
            {p.shortDesc ? <p className="pdp-short rv">{p.shortDesc}</p> : null}
            {p.active ? (
              <p className="active rv">
                <Icon name="flask-conical" />
                <span>
                  {p.active}
                  {p.form ? " · " + p.form : ""}
                </span>
              </p>
            ) : null}
            {full ? (
              <div className="facts rv">
                <div>
                  <small>{t("Principio activo")}</small>
                  <b>{p.active}</b>
                </div>
                <div>
                  <small>{t("Especie")}</small>
                  <b>{(p.species ?? []).join(" y ")}</b>
                </div>
                <div>
                  <small>{t("Presentación")}</small>
                  <b>{p.pres}</b>
                </div>
                <div>
                  <small>{t("Registro")}</small>
                  <b>{p.reg}</b>
                </div>
              </div>
            ) : (
              <div className="pdp-info-card rv">
                <Icon name="info" />
                <span>{t("La información técnica de este producto está en su ficha técnica, disponible en PDF en español y en inglés para médicos registrados.")}</span>
              </div>
            )}
            <div className="pdp-actions">
              <button className="btn btn-primary" type="button" onClick={() => fichaTecnica(p, sheets.data)}>
                <Icon name="file-text" /> {t("Ficha técnica")}
              </button>
              <Link className="btn btn-ghost" to="/representantes">
                <Icon name="users" /> {t("Contactar a un representante")}
              </Link>
              {role === "admin" ? (
                <Link className="btn btn-ghost pdp-edit-btn" to={`/admin/productos/editar/${p.slug}`}>
                  <Icon name="pencil" /> {t("Editar producto")}
                </Link>
              ) : null}
            </div>
            <div className="pdp-pharma">
              <Icon name="shield-check" />
              <span>
                {t("Contenido para profesionales de la salud animal. ¿Observaste un evento adverso?")}{" "}
                <Link to={`/farmacovigilancia?p=${encodeURIComponent(p.slug)}`}>{t("Reporte de farmacovigilancia")}</Link>.
              </span>
            </div>
          </div>
        </div>

        {/* Sección detallada a ancho completo: Descripción y Ficha técnica */}
        <section className="pdp-details rv" aria-label={t("Información del producto")}>
          <div className="tabs pdp-tabs" role="tablist" aria-label={t("Ficha técnica")} onKeyDown={onTabKey}>
            {TABS.map((label, i) => (
              <button
                key={label}
                id={`ptab-${i}`}
                type="button"
                role="tab"
                aria-selected={tab === i}
                aria-controls={`ppane-${i}`}
                tabIndex={tab === i ? 0 : -1}
                className={tab === i ? "on" : undefined}
                onClick={() => setTab(i)}
              >
                <Icon name={i === 0 ? "file-text" : "shield-check"} />
                {t(label)}
              </button>
            ))}
          </div>
          <div className="tabpane pdp-tabpane" id="ppane-0" role="tabpanel" aria-labelledby="ptab-0" hidden={tab !== 0}>
            {p.desc ? (
              <Description text={p.desc} />
            ) : (
              <div className="pdesc-empty">
                <Icon name="file-text" />
                <p>{t("Descripción comercial del producto, editable desde el administrador por el equipo de Marketing.")}</p>
              </div>
            )}
          </div>
          <div className="tabpane pdp-tabpane" id="ppane-1" role="tabpanel" aria-labelledby="ptab-1" hidden={tab !== 1}>
            {role ? (
              <div className="ft-list">
                {(lang === "en" ? (["en", "es"] as const) : (["es", "en"] as const)).map((l, k) => (
                  <div className="locked" key={l}>
                    <Icon name="file-text" />
                    <div>
                      <b style={{ color: "var(--web-navy)" }}>{t(l === "es" ? "Ficha técnica en español" : "Ficha técnica en inglés")}</b>
                      <p style={{ fontSize: 14, color: "var(--muted)" }}>{t("PDF · versión vigente aprobada por el área técnica")}</p>
                    </div>
                    <button className={`btn ${k ? "btn-ghost" : "btn-primary"} btn-sm`} type="button" style={{ marginLeft: "auto" }} onClick={() => fichaPdf(l, sheets.data?.[l]?.url)}>
                      <Icon name="download" /> {t("Descargar PDF")}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="locked">
                <Icon name="lock" />
                <div>
                  <b style={{ color: "var(--web-navy)" }}>{t("Exclusivo para médicos registrados")}</b>
                  <p style={{ fontSize: 14, color: "var(--muted)" }}>{t("Inicia sesión para descargar la ficha técnica en PDF, en español o en inglés.")}</p>
                </div>
                <button className="btn btn-primary btn-sm" type="button" style={{ marginLeft: "auto" }} onClick={() => openLogin({ role: "mvz", stay: true })}>
                  {t("Entrar")}
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
      <section className="sec" style={{ paddingTop: 80 }}>
        <div className="wrap">
          <div className="sec-head">
            <div>
              <span className="eyebrow">{t("Relacionados")}</span>
              <h2 className="h-md" style={{ marginTop: 12 }}>
                {t("También te puede interesar")}
              </h2>
            </div>
            <Link className="btn btn-ghost" to={catHref}>
              {t(p.cat ? `Ver ${p.cat.toLowerCase()}` : "Ver más productos")} <Icon name="arrow-right" />
            </Link>
          </div>
          <div className="grid-p">
            {related.slice(0, 4).map((r) => (
              <ProductCard key={r.slug} product={r} />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
