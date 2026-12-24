/* Confirmación antes de una acción destructiva o de salir (16/12/2026). Vive aquí, fuera del administrador, para usarse
   también en el encabezado y en el panel del médico. title y confirm en español (se traducen); message ya traducido.
   QA 24/12/2026:
   - Se pinta en su propia capa, encima del modal abierto: confirmar algo dentro de un modal ya no lo cierra.
   - tone "danger" pinta el botón como destructivo.
   - El botón queda deshabilitado mientras corre la acción y el diálogo se cierra al terminar (sin doble envío). */
import { useState, type ReactNode } from "react";
import { useT } from "../i18n";
import { createStore, useStore } from "../state/createStore";
import { avisoCierre, closeModal } from "../state/modal";
import { Modal } from "./Modal";

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirm: string;
  onConfirm: () => unknown;
  /* "danger": borrar, cancelar, quitar acceso, sobrescribir. */
  tone?: "danger";
}

const confirmStore = createStore<(ConfirmOptions & { id: number }) | null>(null);
let seq = 0;

export const cerrarConfirmacion = () => confirmStore.set(null);

function ConfirmDialog({ message, confirm, onConfirm, tone }: Omit<ConfirmOptions, "title">) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <div className="modal-b">
      <div style={{ margin: "0 0 18px" }}>{message}</div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={cerrarConfirmacion} disabled={busy}>
          {t("Cancelar")}
        </button>
        <button
          type="button"
          className={tone === "danger" ? "btn btn-ghost btn-sm danger" : "btn btn-primary btn-sm"}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
            } catch {
              /* Quien llama avisa del error (useAction.run); aquí solo se evita una promesa sin manejar. */
            } finally {
              cerrarConfirmacion();
            }
          }}
        >
          {t(confirm)}
        </button>
      </div>
    </div>
  );
}

export function confirmAction(opts: ConfirmOptions): void {
  seq += 1;
  confirmStore.set({ ...opts, id: seq });
}

/* Cierre del modal global por Escape, clic fuera o la X: si el contenido registró una guardia, confirma antes. */
export function pedirCierreModal(): void {
  const aviso = avisoCierre();
  if (!aviso) return closeModal();
  confirmAction({ ...aviso, tone: "danger", onConfirm: closeModal });
}

/* Va una sola vez en App, después de ModalHost. */
export function ConfirmHost() {
  const c = useStore(confirmStore);
  if (!c) return null;
  return (
    <Modal key={c.id} title={c.title} size="sm" onClose={cerrarConfirmacion}>
      <ConfirmDialog message={c.message} confirm={c.confirm} onConfirm={c.onConfirm} tone={c.tone} />
    </Modal>
  );
}

/* El mensaje se traduce al pintarse (el idioma puede cambiar con el modal abierto). */
function Texto({ es }: { es: string }) {
  return <>{useT()(es)}</>;
}

/* Texto en español que se traduce dentro del modal. */
export const textoConfirmacion = (es: string): ReactNode => <Texto es={es} />;
