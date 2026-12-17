/* Editor de producto (crear y editar), inspirado en el editor clásico de WordPress / WooCommerce.
   Rutas: /admin/productos/nuevo y /admin/productos/editar/:slug.
   El slug se genera del nombre hasta que se edita a mano. */
import { useEffect, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import {
  DESC_SECTIONS,
  INVENTORY_STATUS,
  INVENTORY_STATUS_LABEL,
  PRODUCT_STATUS,
  PRODUCT_STATUS_LABEL,
  descBlocks,
  isScheduled,
  productGallery,
  slugify,
  todayMx,
  type AdminProduct,
  type CatalogResponses,
  type InventoryStatus,
  type ProductSaveRequest,
  type ProductStatus,
} from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { ProductImage } from "../../../components/ProductCard";
import { ApiStatus } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiDelete, apiPatch, apiPost, useApi } from "../../../lib/api";
import { openModal } from "../../../state/modal";
import { toast } from "../../../state/toasts";
import { confirmAction, Switch, useAction, useAdminApi } from "../common";
import { MainHead } from "../Shell";
import { NuevaCategoria } from "./Categorias";
import { Galeria } from "./Galeria";
import { productEditHref, productsHref } from "./Productos";

const pad = (n: number) => String(n).padStart(2, "0");
/* ISO -> valor de <input type="datetime-local"> en la hora del navegador. */
export const isoToLocal = (iso: string | undefined): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const localToIso = (v: string): string => (v ? new Date(v).toISOString() : "");

interface Form {
  name: string;
  slug: string;
  shortDesc: string;
  desc: string;
  gallery: string[];
  cat: string;
  categories: string[];
  inventoryStatus: InventoryStatus;
  stock: string;
  sku: string;
  status: ProductStatus;
  publishedAt: string;
  isNew: boolean;
  featured: boolean;
  active: string;
  form: string;
  species: string;
  pres: string;
  via: string;
  reg: string;
}

const toForm = (p: AdminProduct | null, firstCat: string): Form => ({
  name: p?.name ?? "",
  slug: p?.slug ?? "",
  shortDesc: p?.shortDesc ?? "",
  desc: p?.desc ?? "",
  gallery: p ? productGallery(p) : [],
  cat: p?.cat ?? firstCat,
  categories: p?.categories ?? [],
  inventoryStatus: p?.inventoryStatus ?? "in_stock",
  stock: p?.stock === undefined ? "" : String(p.stock),
  sku: p?.sku ?? "",
  status: p?.status ?? "draft",
  publishedAt: isoToLocal(p?.publishedAt),
  isNew: !!p?.isNew,
  featured: !!p?.featured,
  active: p?.active ?? "",
  form: p?.form ?? "",
  species: (p?.species ?? []).join(", "),
  pres: p?.pres ?? "",
  via: p?.via ?? "",
  reg: p?.reg ?? "",
});

const toBody = (f: Form): ProductSaveRequest => ({
  name: f.name.trim(),
  slug: f.slug,
  cat: f.cat,
  categories: f.categories.filter((c) => c !== f.cat),
  img: f.gallery[0] ?? "",
  images: f.gallery.slice(1),
  shortDesc: f.shortDesc,
  desc: f.desc,
  inventoryStatus: f.inventoryStatus,
  stock: f.stock.trim() === "" ? null : Number(f.stock),
  sku: f.sku.trim(),
  status: f.status,
  publishedAt: localToIso(f.publishedAt),
  isNew: f.isNew,
  featured: f.featured,
  active: f.active,
  form: f.form,
  species: f.species
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  pres: f.pres,
  via: f.via,
  reg: f.reg,
});

/* Secciones visuales de la descripción (sync 1:1 con el formato ## Título). */
interface VisualSection {
  heading: string;
  body: string;
}

function parseVisualSections(desc: string): VisualSection[] {
  if (!desc.trim()) return [];
  const sections: VisualSection[] = [];
  let current: VisualSection | null = null;
  const bodyLines: string[] = [];

  const flush = () => {
    if (current) {
      current.body = bodyLines.join("\n").trim();
      sections.push(current);
    } else if (bodyLines.some((l) => l.trim())) {
      sections.push({ heading: "", body: bodyLines.join("\n").trim() });
    }
    bodyLines.length = 0;
  };

  for (const raw of desc.split(/\r?\n/)) {
    const m = /^##\s+(.*)$/.exec(raw.trim());
    if (m) {
      flush();
      current = { heading: m[1]!.trim(), body: "" };
    } else {
      bodyLines.push(raw);
    }
  }
  flush();
  return sections;
}

function serializeVisualSections(sections: VisualSection[]): string {
  return sections
    .map((s) => {
      const h = s.heading.trim();
      const b = s.body.trim();
      if (h && b) return `## ${h}\n\n${b}`;
      if (h) return `## ${h}\n`;
      return b;
    })
    .filter((chunk) => chunk.length > 0)
    .join("\n\n");
}

/* Archivos de ficha técnica (PDF, DOC o DOCX) en Supabase Storage por idioma. */
interface TechSheetFile {
  name: string;
  url: string;
  path: string;
}
interface TechSheetsRes {
  configured: boolean;
  es: TechSheetFile | null;
  en: TechSheetFile | null;
}

const SHEET_MAX_BYTES = 15 * 1024 * 1024;
const SHEET_EXT_RE = /\.(pdf|doc|docx)$/i;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === "string" ? r.result : "");
    r.onerror = () => reject(new Error("No se pudo leer el archivo."));
    r.readAsDataURL(file);
  });
}

function FichaTecnicaDocs({ slug }: { slug: string }) {
  const t = useT();
  const safeSlug = slug.trim();
  const sheets = useApi<TechSheetsRes>(safeSlug ? `/productos/${encodeURIComponent(safeSlug)}/fichas` : null);
  const [busyLang, setBusyLang] = useState<"es" | "en" | null>(null);
  const esRef = useRef<HTMLInputElement>(null);
  const enRef = useRef<HTMLInputElement>(null);

  const onPick = async (lang: "es" | "en", file: File | undefined) => {
    if (!file || !safeSlug) return;
    if (!SHEET_EXT_RE.test(file.name)) {
      toast("El archivo debe ser PDF, DOC o DOCX");
      return;
    }
    if (file.size > SHEET_MAX_BYTES) {
      toast("El archivo pesa más de 15 MB");
      return;
    }
    setBusyLang(lang);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await apiPost<TechSheetFile>("/admin/fichas", { slug: safeSlug, lang, filename: file.name, dataUrl });
      toast(lang === "es" ? "Ficha técnica en español subida" : "Ficha técnica en inglés subida");
      sheets.refetch();
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "No se pudo subir el archivo");
    } finally {
      setBusyLang(null);
    }
  };

  const onRemove = async (lang: "es" | "en") => {
    if (!safeSlug) return;
    setBusyLang(lang);
    try {
      await apiDelete(`/admin/fichas/${encodeURIComponent(safeSlug)}/${lang}`);
      toast("Archivo eliminado");
      sheets.refetch();
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "No se pudo eliminar el archivo");
    } finally {
      setBusyLang(null);
    }
  };

  return (
    <div className="wp-sheet-docs">
      <div className="wp-sheet-head">
        <h3>
          <Icon name="file-text" /> {t("Archivo de ficha técnica (PDF, DOC o DOCX)")}
        </h3>
        <p className="ce-hint">{t("Sube el documento oficial que comparte el área técnica (máx. 15 MB). Queda disponible en la ficha pública.")}</p>
      </div>
      {!safeSlug ? (
        <p className="ce-hint">{t("Escribe primero el nombre del producto para habilitar la carga de archivos.")}</p>
      ) : (
        <div className="wp-sheet-grid">
          {(
            [
              ["es", "Ficha técnica (Español)", esRef],
              ["en", "Ficha técnica (Inglés)", enRef],
            ] as const
          ).map(([lang, label, ref]) => {
            const current = sheets.data?.[lang] ?? null;
            const busy = busyLang === lang;
            return (
              <div key={lang} className="wp-sheet-slot">
                <input
                  ref={ref}
                  className="sr"
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  aria-label={t(label)}
                  onChange={(e) => {
                    const input = e.currentTarget;
                    const file = input.files?.[0];
                    input.value = "";
                    void onPick(lang, file);
                  }}
                />
                <div className="wp-sheet-info">
                  <b>{t(label)}</b>
                  {current ? (
                    <a href={current.url} target="_blank" rel="noreferrer" className="wp-sheet-link">
                      <Icon name="download" /> {current.name}
                    </a>
                  ) : (
                    <span className="ce-hint">{t("Sin archivo cargado")}</span>
                  )}
                </div>
                <div className="wp-sheet-acts">
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => ref.current?.click()}>
                    <Icon name="upload" /> {t(busy ? "Subiendo..." : current ? "Reemplazar" : "Subir archivo")}
                  </button>
                  {current ? (
                    <button type="button" className="mini danger" disabled={busy} onClick={() =>
                      confirmAction({
                        title: "Quitar archivo",
                        message: t("Se quita el archivo «{a}» del producto.").replace("{a}", t(label)),
                        confirm: "Quitar",
                        onConfirm: () => onRemove(lang),
                      })
                    } aria-label={`${t("Quitar")} ${t(label)}`}>
                      <Icon name="trash-2" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* Lista de categorías con scroll suave al pasar el cursor cerca de los bordes y rueda directa sin bloqueo de Lenis. */
function HoverScrollCategories({
  categories,
  selected,
  onToggle,
}: {
  categories: string[];
  selected: string[];
  onToggle: (cat: string, checked: boolean) => void;
}) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef(0);
  const rafRef = useRef(0);

  const stopScroll = () => {
    speedRef.current = 0;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  };

  useEffect(() => stopScroll, []);

  const tick = () => {
    const el = boxRef.current;
    if (!el || !speedRef.current) {
      rafRef.current = 0;
      return;
    }
    el.scrollTop += speedRef.current;
    rafRef.current = requestAnimationFrame(tick);
  };

  const onMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    const el = boxRef.current;
    if (!el || el.scrollHeight <= el.clientHeight) {
      stopScroll();
      return;
    }
    const rect = el.getBoundingClientRect();
    const y = (e.clientY - rect.top) / rect.height;
    const edge = 0.28;
    if (y < edge) {
      speedRef.current = -Math.ceil(((edge - y) / edge) * 5);
    } else if (y > 1 - edge) {
      speedRef.current = Math.ceil(((y - (1 - edge)) / edge) * 5);
    } else {
      speedRef.current = 0;
    }
    if (speedRef.current && !rafRef.current) {
      rafRef.current = requestAnimationFrame(tick);
    }
  };

  return (
    <div ref={boxRef} className="wp-cat-checklist" data-lenis-prevent onMouseMove={onMouseMove} onMouseLeave={stopScroll}>
      {categories.map((c) => (
        <label key={c} className="ce-chk wp-cat-item">
          <input type="checkbox" checked={selected.includes(c)} onChange={(e) => onToggle(c, e.target.checked)} /> <span>{t(c)}</span>
        </label>
      ))}
    </div>
  );
}

/* Caja colapsable estilo metabox de WordPress. */
export function MetaBox({ title, defaultOpen = true, className = "", children }: { title: string; defaultOpen?: boolean; className?: string; children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`wp-box ${className}${open ? "" : " collapsed"}`}>
      <header className="wp-box-head">
        <h2>{title}</h2>
        <button type="button" className="wp-box-toggle" aria-expanded={open} aria-label={`${t(open ? "Contraer" : "Expandir")} ${title}`} onClick={() => setOpen((o) => !o)}>
          <Icon name="chevron-down" />
        </button>
      </header>
      {open ? <div className="wp-box-body">{children}</div> : null}
    </section>
  );
}

/* Vista previa rápida de los cambios antes de publicar. */
function ProductPreviewModal({ f }: { f: Form }) {
  const t = useT();
  const blocks = descBlocks(f.desc);
  return (
    <div className="modal-b wp-preview">
      <div className="wp-preview-head">
        <div className="wp-preview-img">
          <ProductImage product={{ name: f.name || t("Sin nombre"), img: f.gallery[0] ?? "" }} />
        </div>
        <div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            {f.isNew ? <span className="badge badge-new">{t("Nuevo")}</span> : null}
            {f.cat ? <span className="badge badge-soft">{t(f.cat)}</span> : null}
          </div>
          <h3 style={{ margin: "0 0 8px", fontSize: 22 }}>{f.name || t("Producto sin título")}</h3>
          {f.shortDesc ? <p style={{ color: "var(--muted)", margin: "0 0 10px" }}>{f.shortDesc}</p> : null}
          {f.active ? (
            <p style={{ fontSize: 13.5, color: "var(--web-blue)", fontWeight: 600, margin: 0 }}>
              {f.active}
              {f.form ? ` · ${f.form}` : ""}
            </p>
          ) : null}
        </div>
      </div>
      <div className="wp-preview-desc">
        {blocks.length ? (
          blocks.map((b, i) =>
            b.kind === "h" ? (
              <h4 key={i} className="wp-preview-h">
                {b.text}:
              </h4>
            ) : (
              <p key={i} className="wp-preview-p">
                {b.text}
              </p>
            ),
          )
        ) : (
          <p className="ce-hint">{t("Aún no hay descripción completa.")}</p>
        )}
      </div>
    </div>
  );
}

export function ProductoEditorPage({ slug }: { slug: string | null }) {
  const cats = useAdminApi<CatalogResponses["categorias"]>("/categorias");
  const prod = useAdminApi<AdminProduct>(slug ? `/admin/productos/${encodeURIComponent(slug)}` : null);
  if (slug && !prod.data) return <ApiStatus loading={prod.loading} error={prod.error} onRetry={prod.refetch} />;
  if (!cats.data) return <ApiStatus loading={cats.loading} error={cats.error} onRetry={cats.refetch} />;
  return <Editor key={slug ?? "nuevo"} product={slug ? (prod.data ?? null) : null} categories={cats.data} />;
}

function Editor({ product, categories }: { product: AdminProduct | null; categories: string[] }) {
  const t = useT();
  const navigate = useNavigate();
  const [f, setF] = useState<Form>(() => toForm(product, categories[0] ?? ""));
  const [manualSlug, setManualSlug] = useState(!!product);
  const [editingSlug, setEditingSlug] = useState(false);
  const [descTab, setDescTab] = useState<"visual" | "code">("visual");
  const [blockKind, setBlockKind] = useState<"p" | "h">("p");
  const slugRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const { busy, run } = useAction();

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const field = (k: keyof Form) => (e: { target: { value: string } }) => set(k, e.target.value as never);

  const sections = parseVisualSections(f.desc);
  const wordCount = f.desc.trim() ? f.desc.trim().split(/\s+/).length : 0;

  const updateSections = (next: VisualSection[]) => set("desc", serializeVisualSections(next));

  const addSection = (title: string) => {
    set("desc", (f.desc.trim() ? f.desc.trimEnd() + "\n\n" : "") + `## ${title}\n`);
  };

  const insertSnippet = (snippet: string) => {
    const el = descRef.current;
    if (descTab === "code" && el) {
      const start = el.selectionStart ?? f.desc.length;
      const end = el.selectionEnd ?? f.desc.length;
      const next = f.desc.slice(0, start) + snippet + f.desc.slice(end);
      set("desc", next);
      requestAnimationFrame(() => {
        el.focus();
        const pos = start + snippet.length;
        el.setSelectionRange(pos, pos);
      });
    } else {
      set("desc", (f.desc.trim() ? f.desc.trimEnd() + "\n" : "") + snippet);
    }
  };

  const resetContent = () => {
    if (!f.desc.trim()) return;
    confirmAction({
      title: "Restablecer contenido",
      message: t("Se limpiará el texto actual de la descripción completa."),
      confirm: "Restablecer",
      onConfirm: async () => {
        set("desc", "");
      },
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.slug) {
      set("slug", slugify(f.name));
      return;
    }
    const body = toBody(f);
    const ok = product ? (f.status === "published" ? "Producto actualizado" : "Borrador guardado") : f.status === "published" ? "Producto publicado" : "Borrador guardado";
    const r = await run(() => (product ? apiPatch<AdminProduct>(`/admin/productos/${product.slug}`, body) : apiPost<AdminProduct>("/admin/productos", body)), ok);
    if (r && (!product || r.slug !== product.slug)) navigate(productEditHref(r.slug), { replace: true });
  };

  const duplicate = async () => {
    if (!product) return;
    const r = await run(() => apiPost<AdminProduct>(`/admin/productos/${product.slug}/duplicar`), "Producto duplicado como borrador");
    if (r) navigate(productEditHref(r.slug));
  };

  const remove = () =>
    product &&
    confirmAction({
      title: "Eliminar producto",
      message: `${t("Se eliminará")} «${product.name}» ${t("del catálogo.")} ${t("No se puede deshacer.")}`,
      confirm: "Eliminar",
      onConfirm: async () => {
        const r = await run(() => apiDelete(`/admin/productos/${product.slug}`).then(() => true), "Producto eliminado");
        if (r) navigate(productsHref);
      },
    });

  const openPreview = () => openModal({ title: `${t("Vista previa")} · ${f.name || t("Producto")}`, size: "md", content: <ProductPreviewModal f={f} /> });

  const scheduled = f.status === "published" && !!f.publishedAt && isScheduled({ status: f.status, publishedAt: localToIso(f.publishedAt) }, new Date());
  const pubDateLabel = f.publishedAt ? todayMx(new Date(f.publishedAt)) : t("Al publicar");

  return (
    <>
      <MainHead
        title={product ? "Editar producto" : "Añadir nuevo producto"}
        sub={product ? undefined : "Completa la ficha y guárdala como borrador o publícala"}
        actions={
          <Link className="btn btn-ghost btn-sm" to={productsHref}>
            <Icon name="arrow-left" /> {t("Todos los productos")}
          </Link>
        }
      />
      <form className="prod-ed wp-ed" onSubmit={submit}>
        <div className="prod-ed-main">
          {/* Título prominente + Enlace permanente (estilo WordPress) */}
          <div className="wp-title-wrap">
            <label className="sr" htmlFor="peName">
              {t("Nombre del producto")}
            </label>
            <input
              className="input wp-title-input"
              id="peName"
              required
              maxLength={160}
              placeholder={t("Nombre del producto (ej. Vibix Rabia)")}
              value={f.name}
              onChange={(e) => {
                const name = e.target.value;
                setF((x) => ({ ...x, name, slug: manualSlug ? x.slug : slugify(name) }));
              }}
            />
            <div className="wp-permalink">
              <span className="wp-permalink-lbl">{t("Enlace permanente")}:</span>
              <span className="wp-permalink-url">
                <span className="wp-permalink-base">https://kironmexico.com/producto/</span>
                <label className="sr" htmlFor="peSlug">
                  {t("Enlace permanente (slug)")}
                </label>
                <input
                  ref={slugRef}
                  className={editingSlug ? "wp-slug-input editing" : "wp-slug-input"}
                  id="peSlug"
                  required
                  maxLength={80}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  value={f.slug}
                  onFocus={() => setEditingSlug(true)}
                  onChange={(e) => {
                    setManualSlug(true);
                    set("slug", e.target.value.toLowerCase());
                  }}
                  onBlur={() => {
                    set("slug", slugify(f.slug) || slugify(f.name));
                    setEditingSlug(false);
                  }}
                />
                <span className="wp-permalink-base">/</span>
              </span>
              <button
                type="button"
                className="wp-inline-btn"
                onClick={() => {
                  if (editingSlug) {
                    set("slug", slugify(f.slug) || slugify(f.name));
                    setEditingSlug(false);
                  } else {
                    setEditingSlug(true);
                    requestAnimationFrame(() => slugRef.current?.focus());
                  }
                }}
              >
                {t(editingSlug ? "Aceptar" : "Editar")}
              </button>
            </div>
          </div>

          {/* Descripción del producto (con barra de herramientas + pestañas Visual / Código) */}
          <MetaBox title={t("Descripción del producto")} className="wp-desc-box">
            <div className="wp-ed-top">
              <div className="wp-ed-quick" role="group" aria-label={t("Insertar sección")}>
                {DESC_SECTIONS.map((s) => (
                  <button key={s} type="button" className="wp-tool-pill" onClick={() => addSection(s)}>
                    <Icon name="plus" /> {t(s)}
                  </button>
                ))}
                <button type="button" className="wp-tool-pill ghost" disabled={!f.desc.trim()} onClick={resetContent}>
                  <Icon name="rotate-ccw" /> {t("Restablecer")}
                </button>
              </div>
              <div className="wp-ed-tabs" role="tablist" aria-label={t("Modo del editor")}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={descTab === "visual"}
                  className={descTab === "visual" ? "wp-tab on" : "wp-tab"}
                  onClick={() => setDescTab("visual")}
                >
                  {t("Visual")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={descTab === "code"}
                  className={descTab === "code" ? "wp-tab on" : "wp-tab"}
                  onClick={() => setDescTab("code")}
                >
                  {t("Código")}
                </button>
              </div>
            </div>

            <div className="wp-toolbar" role="toolbar" aria-label={t("Formato de descripción")}>
              <select
                className="wp-tb-select"
                aria-label={t("Tipo de bloque")}
                value={blockKind}
                onChange={(e) => {
                  const v = e.target.value as "p" | "h";
                  setBlockKind(v);
                  if (v === "h") {
                    addSection(t("Nueva sección"));
                    setBlockKind("p");
                  }
                }}
              >
                <option value="p">{t("Párrafo")}</option>
                <option value="h">{t("Título de sección")}</option>
              </select>
              <span className="wp-tb-sep" aria-hidden="true" />
              <button type="button" className="wp-tb-btn" title={t("Agregar sección")} aria-label={t("Agregar sección")} onClick={() => addSection(t("Nueva sección"))}>
                <b>H</b>
              </button>
              <button type="button" className="wp-tb-btn" title={t("Lista con viñetas")} aria-label={t("Lista con viñetas")} onClick={() => insertSnippet("• ")}>
                <Icon name="list" />
              </button>
              <button type="button" className="wp-tb-btn" title={t("Lista numerada")} aria-label={t("Lista numerada")} onClick={() => insertSnippet("1. ")}>
                <Icon name="list-ordered" />
              </button>
              <span className="wp-tb-sep" aria-hidden="true" />
              <button type="button" className="wp-tb-btn wide" onClick={openPreview}>
                <Icon name="eye" /> {t("Vista previa")}
              </button>
            </div>

            {/* Modo Visual: escritura libre o por secciones, con botón + para añadir más secciones */}
            {descTab === "visual" ? (
              <div className="wp-visual-canvas">
                {sections.length ? (
                  sections.map((sec, idx) => (
                    <div key={idx} className="wp-vsec">
                      <div className="wp-vsec-head">
                        {sec.heading || idx > 0 ? (
                          <input
                            type="text"
                            className="wp-vsec-title"
                            aria-label={`${t("Título de sección")} ${idx + 1}`}
                            placeholder={t("TÍTULO DE SECCIÓN (EJ. INDICACIONES)")}
                            value={sec.heading}
                            onChange={(e) => {
                              const next = sections.map((s, k) => (k === idx ? { ...s, heading: e.target.value } : s));
                              updateSections(next);
                            }}
                          />
                        ) : (
                          <span className="wp-vsec-intro">{t("Texto libre")}</span>
                        )}
                        <div className="wp-vsec-acts">
                          <button
                            type="button"
                            className="wp-vsec-btn add"
                            title={t("Insertar sección debajo")}
                            aria-label={`${t("Insertar sección debajo")} ${idx + 1}`}
                            onClick={() => {
                              const next = [...sections];
                              next.splice(idx + 1, 0, { heading: t("Nueva sección"), body: "" });
                              updateSections(next);
                            }}
                          >
                            <Icon name="plus" />
                          </button>
                          {idx > 0 ? (
                            <button
                              type="button"
                              className="wp-vsec-btn"
                              title={t("Subir sección")}
                              aria-label={`${t("Subir sección")} ${idx + 1}`}
                              onClick={() => {
                                const next = [...sections];
                                [next[idx - 1], next[idx]] = [next[idx]!, next[idx - 1]!];
                                updateSections(next);
                              }}
                            >
                              ↑
                            </button>
                          ) : null}
                          {idx < sections.length - 1 ? (
                            <button
                              type="button"
                              className="wp-vsec-btn"
                              title={t("Bajar sección")}
                              aria-label={`${t("Bajar sección")} ${idx + 1}`}
                              onClick={() => {
                                const next = [...sections];
                                [next[idx], next[idx + 1]] = [next[idx + 1]!, next[idx]!];
                                updateSections(next);
                              }}
                            >
                              ↓
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="wp-vsec-btn danger"
                            title={t("Quitar sección")}
                            aria-label={`${t("Quitar sección")} ${idx + 1}`}
                            onClick={() => updateSections(sections.filter((_, k) => k !== idx))}
                          >
                            <Icon name="x" />
                          </button>
                        </div>
                      </div>
                      <textarea
                        className="wp-vsec-body"
                        rows={Math.max(3, sec.body.split("\n").length + 1)}
                        aria-label={`${t("Contenido de")} ${sec.heading || t("sección")}`}
                        placeholder={t("Escribe libremente el texto aquí...")}
                        value={sec.body}
                        onChange={(e) => {
                          const next = sections.map((s, k) => (k === idx ? { ...s, body: e.target.value } : s));
                          updateSections(next);
                        }}
                      />
                    </div>
                  ))
                ) : (
                  <textarea
                    className="wp-vsec-free"
                    rows={10}
                    aria-label={t("Escribir descripción libremente")}
                    placeholder={t("Empieza a escribir libremente la descripción del producto, o usa el botón + para agregar secciones...")}
                    value={f.desc}
                    onChange={field("desc")}
                  />
                )}
                <div className="wp-add-sec-bar">
                  <button type="button" className="wp-add-sec-btn" onClick={() => addSection(t("Nueva sección"))}>
                    <Icon name="plus" /> {t("Agregar sección")}
                  </button>
                </div>
              </div>
            ) : null}

            {/* Textarea principal (visible en pestaña Código, montado para accesibilidad y sincronización) */}
            <label className="sr" htmlFor="peDesc">
              {t("Descripción completa")}
            </label>
            <textarea
              ref={descRef}
              className="input wp-code-area"
              id="peDesc"
              rows={14}
              maxLength={20000}
              hidden={descTab === "visual"}
              placeholder={"## Indicaciones\nInmunización activa...\n\n## Especies\nCaninos y Felinos"}
              value={f.desc}
              onChange={field("desc")}
            />

            <div className="wp-ed-foot">
              <span>
                {t("Palabras")}: <b>{wordCount}</b> · {t("Secciones")}: <b>{sections.filter((s) => s.heading).length}</b>
              </span>
              <span>{t("Las líneas que empiezan con ## se muestran como títulos de sección.")}</span>
            </div>
          </MetaBox>

          {/* Descripción corta */}
          <MetaBox title={t("Descripción corta del producto")}>
            <label className="sr" htmlFor="peShort">
              {t("Descripción corta")}
            </label>
            <textarea
              className="input"
              id="peShort"
              rows={3}
              maxLength={600}
              placeholder={t("Resumen breve que aparece junto al nombre del producto en la ficha.")}
              value={f.shortDesc}
              onChange={field("shortDesc")}
            />
          </MetaBox>

          {/* Galería de fotos */}
          <MetaBox title={t("Fotos del producto")}>
            <Galeria name={f.name} images={f.gallery} onChange={(g) => set("gallery", g)} />
          </MetaBox>

          {/* Ficha técnica */}
          <MetaBox title={t("Ficha técnica")} defaultOpen>
            <div className="grid2">
              {(
                [
                  ["active", "Principio activo", 200],
                  ["form", "Forma farmacéutica", 120],
                  ["species", "Especies (separadas por coma)", 400],
                  ["pres", "Presentación", 200],
                  ["via", "Vía de administración", 80],
                  ["reg", "Registro", 60],
                ] as const
              ).map(([k, label, max]) => (
                <div className="form-row" key={k}>
                  <label className="l" htmlFor={`pe-${k}`}>
                    {t(label)}
                  </label>
                  <input className="input" id={`pe-${k}`} maxLength={max} value={f[k]} onChange={field(k)} />
                </div>
              ))}
            </div>
            <FichaTecnicaDocs slug={f.slug} />
          </MetaBox>
        </div>

        {/* Barra lateral derecha (estilo WordPress / WooCommerce) */}
        <aside className="prod-ed-side">
          <MetaBox title={t("Publicar")} className="wp-publish">
            <div className="wp-pub-top">
              <button type="button" className="btn btn-ghost btn-sm" onClick={openPreview}>
                <Icon name="eye" /> {t("Vista previa de los cambios")}
              </button>
            </div>

            <div className="wp-pub-rows">
              <div className="wp-pub-row">
                <Icon name="file-check" />
                <div className="wp-pub-field">
                  <label className="wp-pub-lbl" htmlFor="peStatus">
                    {t("Estado")}
                  </label>
                  <select className="input wp-pub-select" id="peStatus" value={f.status} onChange={field("status")}>
                    {PRODUCT_STATUS.map((s) => (
                      <option key={s} value={s}>
                        {t(PRODUCT_STATUS_LABEL[s])}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="wp-pub-row">
                <Icon name="globe" />
                <div className="wp-pub-field">
                  <span className="wp-pub-lbl">{t("Visibilidad")}:</span>
                  <b>{t(f.status === "published" ? (scheduled ? "Programado" : "Público") : "Solo administrador")}</b>
                </div>
              </div>

              <div className="wp-pub-row">
                <Icon name="calendar" />
                <div className="wp-pub-field">
                  <label className="wp-pub-lbl" htmlFor="peDate">
                    {t("Fecha de publicación")}: <b>{pubDateLabel}</b>
                  </label>
                  <input className="input wp-pub-date" id="peDate" type="datetime-local" value={f.publishedAt} onChange={field("publishedAt")} />
                </div>
              </div>

              <div className="wp-pub-row">
                <Icon name="store" />
                <div className="wp-pub-field">
                  <span className="wp-pub-lbl">{t("Visibilidad catálogo")}:</span>
                  <div className="wp-pub-switches">
                    <div className="prod-ed-sw">
                      <Switch on={f.featured} label="Destacado" onToggle={() => set("featured", !f.featured)} />
                      <span>{t("Destacado")}</span>
                    </div>
                    <div className="prod-ed-sw">
                      <Switch on={f.isNew} label="Nuevo" onToggle={() => set("isNew", !f.isNew)} />
                      <span>{t("Nuevo")}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {product ? (
              <div className="wp-pub-links">
                <button type="button" className="wp-link-act" disabled={busy} onClick={duplicate}>
                  <Icon name="copy" /> {t("Duplicar esto")}
                </button>
                {product.status === "published" ? (
                  <a className="wp-link-act" href={`/producto/${product.slug}`} target="_blank" rel="noreferrer">
                    <Icon name="external-link" /> {t("Ver en el sitio")}
                  </a>
                ) : null}
              </div>
            ) : null}

            <div className="wp-pub-foot">
              {product ? (
                <button type="button" className="wp-trash-btn" disabled={busy} onClick={remove}>
                  <Icon name="trash-2" /> {t("Eliminar")}
                </button>
              ) : (
                <span />
              )}
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                {t(f.status === "draft" ? "Guardar borrador" : product?.status === "published" ? "Actualizar" : "Publicar")}
              </button>
            </div>
          </MetaBox>

          <MetaBox title={t("Categorías")}>
            <div className="form-row">
              <label className="l" htmlFor="peCat">
                {t("Categoría principal")}
              </label>
              <select className="input" id="peCat" value={f.cat} onChange={field("cat")}>
                <option value="">{t("Sin categoría")}</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {t(c)}
                  </option>
                ))}
              </select>
            </div>
            <fieldset className="prod-ed-cats">
              <legend className="l">{t("Categorías adicionales")}</legend>
              <HoverScrollCategories
                categories={categories.filter((c) => c !== f.cat)}
                selected={f.categories}
                onToggle={(c, checked) => set("categories", checked ? [...f.categories, c] : f.categories.filter((x) => x !== c))}
              />
            </fieldset>
            <NuevaCategoria onCreada={(c) => setF((x) => (x.cat ? { ...x, categories: [...x.categories, c] } : { ...x, cat: c }))} />
          </MetaBox>

          <MetaBox title={t("Inventario")}>
            <div className="form-row">
              <label className="l" htmlFor="peInv">
                {t("Estado del inventario")}
              </label>
              <select className="input" id="peInv" value={f.inventoryStatus} onChange={field("inventoryStatus")}>
                {INVENTORY_STATUS.map((s) => (
                  <option key={s} value={s}>
                    {t(INVENTORY_STATUS_LABEL[s])}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid2">
              <div className="form-row">
                <label className="l" htmlFor="peStock">
                  {t("Cantidad")}
                </label>
                <input className="input" id="peStock" type="number" min={0} max={1000000} step={1} value={f.stock} onChange={field("stock")} />
              </div>
              <div className="form-row">
                <label className="l" htmlFor="peSku">
                  {t("SKU")}
                </label>
                <input className="input" id="peSku" maxLength={64} value={f.sku} onChange={field("sku")} />
              </div>
            </div>
          </MetaBox>
        </aside>
      </form>
    </>
  );
}
