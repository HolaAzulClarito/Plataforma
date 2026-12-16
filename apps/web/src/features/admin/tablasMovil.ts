/* Tablas del administrador en móvil (16/12/2026). En pantallas angostas cada fila de .tbl se pinta como tarjeta
   (admin-movil.css) y cada celda necesita el nombre de su columna: aquí se copia el texto del encabezado (thead th)
   a data-label de cada td. Respeta colspan. Un MutationObserver vuelve a etiquetar cuando cambian filas o columnas
   (filtros, paginación, carga). Solo escribe atributos que React no administra, así que no choca con el render. */
import { useEffect, useRef, type RefObject } from "react";

/* Texto visible del encabezado: lo que solo es para lectores de pantalla (.sr, p. ej. "Seleccionar") no se repite. */
function textoVisible(th: Element): string {
  let texto = "";
  const recorrer = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) texto += n.textContent ?? "";
    else if (n instanceof Element && !n.classList.contains("sr")) n.childNodes.forEach(recorrer);
  };
  recorrer(th);
  return texto.replace(/\s+/g, " ").trim();
}

export function etiquetarTablas(root: ParentNode): void {
  root.querySelectorAll("table.tbl").forEach((tbl) => {
    const encabezados = Array.from(tbl.querySelectorAll("thead tr:last-child th"), textoVisible);
    if (!encabezados.length) return;
    tbl.querySelectorAll("tbody tr").forEach((tr) => {
      let col = 0;
      for (const celda of Array.from(tr.children)) {
        if (!(celda instanceof HTMLTableCellElement)) continue;
        const etiqueta = celda.colSpan > 1 ? "" : (encabezados[col] ?? "");
        if (celda.getAttribute("data-label") !== etiqueta) celda.setAttribute("data-label", etiqueta);
        col += celda.colSpan || 1;
      }
    });
  });
}

export function useEtiquetasTablas(ref: RefObject<HTMLElement | null>): void {
  const pendiente = useRef(0);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    etiquetarTablas(root);
    const obs = new MutationObserver(() => {
      if (pendiente.current) return;
      pendiente.current = requestAnimationFrame(() => {
        pendiente.current = 0;
        etiquetarTablas(root);
      });
    });
    obs.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      obs.disconnect();
      cancelAnimationFrame(pendiente.current);
      pendiente.current = 0;
    };
  }, [ref]);
}
