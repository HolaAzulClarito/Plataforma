/* Bus del modal global (un modal a la vez, como el demo). ModalHost lo pinta con <Modal>.
   openModal({ title: "Texto en español", content: <JSX/>, size: "sm" }); closeModal(). */
import type { ReactNode } from "react";
import { createStore, useStore } from "./createStore";

export interface ModalOptions {
  /* Título en español; el Modal lo traduce con t(). */
  title: string;
  content: ReactNode;
  size?: "sm" | "md";
  /* Se llama al cerrar por cualquier vía (botón, Escape, clic fuera). */
  onClose?: () => void;
}

export interface ModalState extends ModalOptions {
  id: number;
}

export const modalStore = createStore<ModalState | null>(null);
let seq = 0;

/* Guardia de cierre (QA 24/12/2026): el contenido del modal la registra cuando cerrarlo perdería algo (un examen en
   curso). Si devuelve un aviso, Escape, el clic fuera y la X piden confirmación antes de cerrar. closeModal() la ignora. */
export interface AvisoCierre {
  title: string;
  message: string;
  confirm: string;
}
let guardia: (() => AvisoCierre | null) | null = null;
export function protegerCierre(g: (() => AvisoCierre | null) | null): void {
  guardia = g;
}
export const avisoCierre = (): AvisoCierre | null => guardia?.() ?? null;

export function openModal(opts: ModalOptions): void {
  seq += 1;
  guardia = null;
  modalStore.set({ ...opts, id: seq });
}

export function closeModal(): void {
  const cur = modalStore.get();
  if (!cur) return;
  guardia = null;
  modalStore.set(null);
  cur.onClose?.();
}

export const useModalState = () => useStore(modalStore);
export const isModalOpen = () => modalStore.get() !== null;
