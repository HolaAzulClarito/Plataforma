/* Productos (ADR-009): listado estilo e-commerce con búsqueda, filtros y acciones rápidas. Ruta: /admin/productos. */
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  INVENTORY_STATUS_LABEL,
  isScheduled,
  productCategories,
  todayMx,
  type AdminProduct,
  type AdminProductList,
  type CatalogResponses,
  type InventoryStatus,
  type ProductListInventory,
  type ProductListStatus,
} from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { ProductImage } from "../../../components/ProductCard";
import { ApiStatus } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiDelete, apiPost } from "../../../lib/api";
import { confirmAction, EmptyRow, FilterSelect, qs, SearchBox, StateTag, useAction, useAdminApi } from "../common";
import { MainHead } from "../Shell";
import { openCategorias } from "./Categorias";

export const productsHref = "/admin/productos";
export const productEditHref = (slug: string) => `/admin/productos/editar/${slug}`;
export const productNewHref = "/admin/productos/nuevo";

const PILLS: Array<[ProductListStatus, string, "all" | "published" | "draft"]> = [
  ["", "Todos", "all"],
  ["published", "Publicados", "published"],
  ["draft", "Borradores", "draft"],
];

const INV_CLS: Record<InventoryStatus, string> = { in_stock: "st-ok", out_of_stock: "st-draft", on_backorder: "st-rev" };
const INVENTORY_OPTIONS: Array<[ProductListInventory, string]> = [["", "Todo el inventario"], ...(Object.entries(INVENTORY_STATUS_LABEL) as Array<[InventoryStatus, string]>)];

/* Fecha de publicación en DD/MM/AAAA (hora del navegador). */
export const publishedMx = (iso: string | undefined): string => (iso ? todayMx(new Date(iso)) : "");

function StatusCell({ p }: { p: AdminProduct }) {
  const t = useT();
  if (p.status === "draft") return <StateTag cls="st-draft">{t("Borrador")}</StateTag>;
  const scheduled = isScheduled(p, new Date());
  return (
    <>
      <StateTag cls={scheduled ? "st-rev" : "st-ok"}>{t(scheduled ? "Programado" : "Publicado")}</StateTag>
      {p.publishedAt ? <small style={{ display: "block", color: "var(--muted)", marginTop: 4 }}>{publishedMx(p.publishedAt)}</small> : null}
    </>
  );
}

export function ProductosPage() {
  const t = useT();
  const navigate = useNavigate();
  const [status, setStatus] = useState<ProductListStatus>("");
  const [cat, setCat] = useState("");
  const [inventory, setInventory] = useState<ProductListInventory>("");
  const [q, setQ] = useState("");
  const cats = useAdminApi<CatalogResponses["categorias"]>("/categorias");
  const { data, loading, error, refetch } = useAdminApi<AdminProductList>("/admin/productos" + qs({ status, cat, inventory, q }));
  const { busy, run } = useAction();
  const rows = data?.items ?? [];

  const duplicate = async (p: AdminProduct) => {
    const r = await run(() => apiPost<AdminProduct>(`/admin/productos/${p.slug}/duplicar`), "Producto duplicado como borrador");
    if (r) navigate(productEditHref(r.slug));
  };
  const remove = (p: AdminProduct) =>
    confirmAction({
      title: "Eliminar producto",
      message: `${t("Se eliminará")} «${p.name}» ${t("del catálogo.")} ${t("No se puede deshacer.")}`,
      confirm: "Eliminar",
      onConfirm: () => run(() => apiDelete(`/admin/productos/${p.slug}`), "Producto eliminado"),
    });

  return (
    <>
      <MainHead
        title="Productos"
        sub="Catálogo del sitio: fichas, fotos, inventario y publicación"
        actions={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={openCategorias}>
              {t("Categorías")}
            </button>
            <Link className="btn btn-primary btn-sm" to={productNewHref}>
              <Icon name="plus" /> {t("Añadir nuevo producto")}
            </Link>
          </>
        }
      />
      <div className="pills" role="group" aria-label={t("Estado")}>
        {PILLS.map(([k, label, key]) => (
          <button key={k || "todos"} type="button" className={status === k ? "on" : ""} aria-pressed={status === k} onClick={() => setStatus(k)}>
            {t(label)} <em>{data?.counts[key] ?? 0}</em>
          </button>
        ))}
      </div>
      <div className="tool-row">
        <FilterSelect id="pf1" label="Categoría" value={cat} options={[["", "Todas"], ...(cats.data ?? []).map((x): [string, string] => [x, x])]} onChange={setCat} />
        <FilterSelect id="pf2" label="Inventario" value={inventory} options={INVENTORY_OPTIONS} onChange={(v) => setInventory(v as ProductListInventory)} />
        <span className="grow" />
        <SearchBox value={q} placeholder="Buscar por nombre o SKU" onSearch={setQ} loading={loading && Boolean(data)} />
      </div>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      <div className={loading && data ? "tbl-wrap is-loading" : "tbl-wrap"}>
        <table className="tbl prod-tbl">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr">{t("Imagen")}</span>
              </th>
              <th scope="col">{t("Nombre")}</th>
              <th scope="col">{t("SKU")}</th>
              <th scope="col">{t("Inventario")}</th>
              <th scope="col">{t("Categorías")}</th>
              <th scope="col">{t("Publicación")}</th>
              <th scope="col" className="prod-acts-col">
                {t("Acciones")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr
                key={p.slug}
                className="prod-row"
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest("a,button,input,select")) return;
                  navigate(productEditHref(p.slug));
                }}
              >
                <td className="prod-thumb">
                  <Link to={productEditHref(p.slug)} tabIndex={-1} aria-hidden="true">
                    <ProductImage product={p} />
                  </Link>
                </td>
                <td className="prod-name-cell">
                  <Link className="prod-name-link" to={productEditHref(p.slug)}>
                    <b>{p.name}</b>
                  </Link>
                  <div className="prod-acts-left">
                    {p.status === "published" ? (
                      <a className="mini" href={`/producto/${p.slug}`} target="_blank" rel="noreferrer" aria-label={`${t("Ver en el sitio")} · ${p.name}`}>
                        <Icon name="eye" /> {t("Ver")}
                      </a>
                    ) : null}
                    <button type="button" className="mini" disabled={busy} onClick={() => duplicate(p)} aria-label={`${t("Duplicar")} · ${p.name}`}>
                      <Icon name="copy" /> {t("Duplicar")}
                    </button>
                  </div>
                </td>
                <td className="nowrap">{p.sku || "—"}</td>
                <td>
                  <StateTag cls={INV_CLS[p.inventoryStatus]}>{t(INVENTORY_STATUS_LABEL[p.inventoryStatus])}</StateTag>
                  {p.stock !== undefined ? <small style={{ display: "block", color: "var(--muted)", marginTop: 4 }}>{`${p.stock} ${t("pzas.")}`}</small> : null}
                </td>
                <td>{productCategories(p).map((c) => t(c)).join(", ") || "—"}</td>
                <td className="nowrap">
                  <StatusCell p={p} />
                </td>
                <td className="prod-acts-col">
                  <div className="prod-acts">
                    <Link className="mini" to={productEditHref(p.slug)} title={t("Editar")} aria-label={`${t("Editar")} · ${p.name}`}>
                      <Icon name="pencil" /> {t("Editar")}
                    </Link>
                    <button type="button" className="mini danger" disabled={busy} onClick={() => remove(p)} title={t("Borrar")} aria-label={`${t("Borrar")} · ${p.name}`}>
                      <Icon name="trash-2" /> {t("Borrar")}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {data && !rows.length ? <EmptyRow cols={7}>{t("No hay productos con esos filtros.")}</EmptyRow> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
