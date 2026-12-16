/* Confirmación antes de una acción destructiva o de salir (16/12/2026). Vive aquí, fuera del administrador, para usarse
   también en el encabezado y en el panel del médico. title y confirm en español (se traducen); message ya traducido. */
import { useState, type ReactNode } from "react";
import { useT } from "../i18n";
import { closeModal, openModal } from "../state/modal";

function ConfirmDialog({ message, confirm, onConfirm }: { message: ReactNode; confirm: string; onConfirm: () => unknown }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <div className="modal-b">
      <p style={{ margin: "0 0 18px" }}>{message}</p>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => closeModal()}>
          {t("Cancelar")}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            closeModal();
            await onConfirm();
          }}
        >
          {t(confirm)}
        </button>
      </div>
    </div>
  );
}

export function confirmAction(opts: { title: string; message: ReactNode; confirm: string; onConfirm: () => unknown }): void {
  openModal({ title: opts.title, size: "sm", content: <ConfirmDialog message={opts.message} confirm={opts.confirm} onConfirm={opts.onConfirm} /> });
}

/* El mensaje se traduce al pintarse (el idioma puede cambiar con el modal abierto). */
function Texto({ es }: { es: string }) {
  return <>{useT()(es)}</>;
}

/* Texto en español que se traduce dentro del modal. */
export const textoConfirmacion = (es: string): ReactNode => <Texto es={es} />;
