/* Diseño de una constancia con el nombre encima, igual que al descargarla (certSheetHtml en academia/print.ts): imagen
   con su proporción, nombre centrado en (x, y), achicado para caber en el ancho de su espacio (tamNombre).
   Con `onMover`, el espacio del nombre se arrastra con mouse o touch y se mueve con las flechas (Shift = pasos más grandes). */
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { HOJA_UNIDADES, tamNombre, type CajaNombre } from "@kiron/shared";
import { useT } from "../../../i18n";
import { cx } from "../../../lib/cx";

const limitar = (n: number, a: number, b: number) => Math.round(Math.min(b, Math.max(a, n)) * 10) / 10;
const PASO: Record<string, [number, number]> = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] };

export function Lienzo({
  imagen,
  aspecto,
  caja,
  nombre,
  onMover,
  miniatura,
  altoMax,
}: {
  imagen: string | null;
  aspecto: number;
  caja: CajaNombre;
  nombre: string;
  onMover?: (x: number, y: number) => void;
  miniatura?: boolean;
  /* Alto máximo (CSS, p. ej. "190px" o "78vh"): la hoja se angosta para no pasarlo sin deformar el diseño. */
  altoMax?: string;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ id: number; dx: number; dy: number } | null>(null);
  const punto = (e: PointerEvent): [number, number] => {
    const r = ref.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100];
  };
  const abajo = (e: PointerEvent<HTMLDivElement>) => {
    if (!onMover) return;
    e.preventDefault();
    e.currentTarget.focus();
    const [x, y] = punto(e);
    /* Se conserva la distancia al centro: el espacio no "salta" al puntero. */
    arrastre.current = { id: e.pointerId, dx: x - caja.x, dy: y - caja.y };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const mover = (e: PointerEvent<HTMLDivElement>) => {
    const a = arrastre.current;
    if (!onMover || !a || a.id !== e.pointerId) return;
    const [x, y] = punto(e);
    onMover(limitar(x - a.dx, 0, 100), limitar(y - a.dy, 0, 100));
  };
  const soltar = () => {
    arrastre.current = null;
  };
  const tecla = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = PASO[e.key];
    if (!onMover || !d) return;
    e.preventDefault();
    const m = e.shiftKey ? 4 : 1;
    onMover(limitar(caja.x + d[0] * m, 0, 100), limitar(caja.y + d[1] * m, 0, 100));
  };
  const tam = tamNombre(nombre, { size: caja.tam, w: caja.w, peso: caja.peso });
  return (
    <div className={cx("dz-hoja", onMover && "edit", miniatura && "mini")} style={{ aspectRatio: String(aspecto), ...(altoMax ? { maxWidth: `calc(${altoMax} * ${aspecto})` } : {}) }} ref={ref}>
      {imagen ? (
        <img className="cert-bg" src={imagen} alt="" loading="lazy" draggable={false} />
      ) : (
        <div className="cert-base">
          <img src="/img/kiron-logo.png" alt="Kirón" />
          <b>{t("CERTIFICADO")}</b>
        </div>
      )}
      <div
        className="dz-caja"
        style={{ left: `${caja.x}%`, top: `${caja.y}%`, width: `${caja.w}%` }}
        {...(onMover
          ? {
              tabIndex: 0,
              role: "button",
              "aria-label": `${t("Mover el nombre")} · ${Math.round(caja.x)} %, ${Math.round(caja.y)} %`,
              "aria-describedby": "dzAyuda",
              onPointerDown: abajo,
              onPointerMove: mover,
              onPointerUp: soltar,
              onPointerCancel: soltar,
              onKeyDown: tecla,
            }
          : { "aria-hidden": true })}
      >
        <span style={{ fontSize: `${(tam / HOJA_UNIDADES) * 100}cqw`, fontWeight: caja.peso, color: caja.color }}>{nombre}</span>
      </div>
    </div>
  );
}
