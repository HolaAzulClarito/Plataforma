/* Categorías de productos (ADR-017): ventana para crear y borrar, desde /admin/productos, y alta rápida en el editor. */
import { useState, type FormEvent } from "react";
import type { CategoriaAdmin } from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { ApiStatus } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiDelete, apiPost } from "../../../lib/api";
import { closeModal, openModal } from "../../../state/modal";
import { useAction, useAdminApi } from "../common";

export const CATEGORIA_MAX = 80;

/* Nombre y botón Agregar. No es un <form>: dentro del editor quedaría anidado en el del producto. */
export function NuevaCategoria({ onCreada }: { onCreada?: (nombre: string) => void }) {
  const t = useT();
  const { busy, run } = useAction();
  const [nombre, setNombre] = useState("");
  const limpio = nombre.replace(/\s+/g, " ").trim();
  const crear = async () => {
    if (!limpio || busy) return;
    const r = await run(() => apiPost<CategoriaAdmin[]>("/admin/categorias", { nombre: limpio }), "Categoría creada");
    if (!r) return;
    setNombre("");
    onCreada?.(limpio);
  };
  return (
    <div className="cat-nueva">
      <input
        className="input"
        value={nombre}
        maxLength={CATEGORIA_MAX}
        placeholder={t("Nueva categoría")}
        aria-label={t("Nueva categoría")}
        onChange={(e) => setNombre(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          void crear();
        }}
      />
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !limpio} onClick={() => void crear()}>
        <Icon name="plus" /> {t("Agregar")}
      </button>
    </div>
  );
}

function CategoriasForm() {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<CategoriaAdmin[]>("/admin/categorias");
  const { busy, run } = useAction();
  const [porBorrar, setPorBorrar] = useState<string | null>(null);
  const borrar = async (e: FormEvent, nombre: string) => {
    e.preventDefault();
    const r = await run(() => apiDelete<CategoriaAdmin[]>(`/admin/categorias/${encodeURIComponent(nombre)}`), "Categoría borrada");
    if (r) setPorBorrar(null);
  };
  return (
    <div className="modal-b">
      <NuevaCategoria />
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      <ul className="cat-lista" data-lenis-prevent>
        {(data ?? []).map((c) => (
          <li key={c.nombre}>
            {porBorrar === c.nombre ? (
              <form onSubmit={(e) => borrar(e, c.nombre)}>
                <p>
                  {t("¿Borrar {categoria}? Productos que la tienen: {n}. No se borran, solo la pierden.").replace("{categoria}", t(c.nombre)).replace("{n}", String(c.productos))}
                </p>
                <button type="button" className="mini" onClick={() => setPorBorrar(null)}>
                  {t("Cancelar")}
                </button>
                <button type="submit" className="mini danger" disabled={busy}>
                  {t("Borrar categoría")}
                </button>
              </form>
            ) : (
              <>
                <span>{t(c.nombre)}</span>
                <small>{`${c.productos} ${t(c.productos === 1 ? "producto" : "productos")}`}</small>
                <button type="button" className="mini danger" onClick={() => setPorBorrar(c.nombre)} aria-label={`${t("Borrar")} · ${c.nombre}`}>
                  <Icon name="trash-2" />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="enr-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={closeModal}>
          {t("Cerrar")}
        </button>
      </div>
    </div>
  );
}

export const openCategorias = () => openModal({ title: "Categorías", size: "sm", content: <CategoriasForm /> });
