/* Movimiento del sitio (paridad con el demo): Lenis para el scroll suave y GSAP + ScrollTrigger para el revelado de
   los elementos .rv y los contadores [data-count]. Todo se apaga con prefers-reduced-motion. */
import { useEffect, type RefObject } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let lenis: Lenis | null = null;
let registered = false;
const register = () => {
  if (!registered) {
    gsap.registerPlugin(ScrollTrigger);
    registered = true;
  }
};

/* Instancia global de Lenis. Puede ser null (movimiento reducido o tests). */
export const getLenis = () => lenis;

/* Monta Lenis una vez para toda la app. Se llama solo en App. */
export function useLenis(): void {
  useEffect(() => {
    const reduced = prefersReducedMotion();
    document.documentElement.classList.toggle("no-motion", reduced);
    if (reduced) return;
    register();
    /* allowNestedScroll: las listas y paneles con scroll propio (asignación de diseños, panel del editor de banners, lista
       de banners) se desplazan con la rueda del mouse; antes Lenis se quedaba con el gesto y no se movían (24/12/2026).
       Al llegar al final de la lista, la rueda sigue con la página. */
    const l = new Lenis({ duration: 1.1, smoothWheel: true, allowNestedScroll: true });
    lenis = l;
    l.on("scroll", ScrollTrigger.update);
    let raf = 0;
    const loop = (tm: number) => {
      l.raf(tm);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      l.destroy();
      if (lenis === l) lenis = null;
    };
  }, []);
}

/* Detiene / reanuda el scroll suave (el Modal lo detiene mientras está abierto). */
export const stopScroll = () => lenis?.stop();
export const startScroll = () => lenis?.start();

/* Bloqueo del fondo mientras hay un modal, el menú móvil o un diálogo encima (QA 24/12/2026: sin Lenis, con movimiento
   reducido, la página seguía desplazándose detrás del modal). Cuenta los bloqueos: con un diálogo sobre otro, el fondo
   se libera solo cuando se cierra el último. Compensa el ancho de la barra para que la página no brinque. */
let bloqueos = 0;
let previo: { overflow: string; padding: string } | null = null;
export function bloquearScroll(): () => void {
  bloqueos += 1;
  if (bloqueos === 1 && typeof document !== "undefined") {
    const html = document.documentElement;
    const barra = window.innerWidth - html.clientWidth;
    previo = { overflow: html.style.overflow, padding: html.style.paddingRight };
    html.style.overflow = "hidden";
    if (barra > 0) html.style.paddingRight = `${barra}px`;
    stopScroll();
  }
  let liberado = false;
  return () => {
    if (liberado) return;
    liberado = true;
    bloqueos = Math.max(0, bloqueos - 1);
    if (bloqueos === 0 && typeof document !== "undefined") {
      const html = document.documentElement;
      html.style.overflow = previo?.overflow ?? "";
      html.style.paddingRight = previo?.padding ?? "";
      previo = null;
      startScroll();
    }
  };
}

/* Sube al inicio sin animación (cambio de ruta). */
export function scrollToTop(): void {
  if (lenis) lenis.scrollTo(0, { immediate: true });
  if (typeof window.scrollTo === "function") {
    try {
      window.scrollTo(0, 0);
    } catch {
      /* jsdom no implementa scrollTo */
    }
  }
}

/* Desplaza hasta un id (APP.scrollTo del demo), dejándolo debajo del encabezado fijo. Si la página sigue creciendo
   (imágenes o secciones que cargan después), corrige la posición una vez (QA 24/12/2026: ?sec=grabaciones quedaba
   debajo del encabezado o no llegaba). */
export function scrollToId(id: string, offset?: number): void {
  const ir = () => {
    const el = document.getElementById(id);
    if (!el) return null;
    const hdr = document.querySelector("header")?.getBoundingClientRect();
    const margen = offset ?? -((hdr && hdr.bottom > 0 ? hdr.bottom : 0) + 16);
    const destino = Math.max(0, el.getBoundingClientRect().top + window.scrollY + margen);
    if (lenis) lenis.scrollTo(destino, { immediate: prefersReducedMotion() });
    else if (typeof window.scrollTo === "function") {
      try {
        window.scrollTo({ top: destino, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      } catch {
        /* jsdom no implementa scrollTo */
      }
    }
    return destino;
  };
  const primero = ir();
  if (primero === null) return;
  window.setTimeout(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const hdr = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
    if (top < hdr - 2 || top > hdr + 200) ir();
  }, 900);
}

const showNow = (el: HTMLElement) => {
  el.style.opacity = "1";
  el.style.transform = "none";
};

/* Los elementos ya procesados se registran por montaje (WeakSet), no en el DOM: si se marcaran con data-*, la marca
   sobreviviría a ctx.revert() (StrictMode, remontar el layout) y el elemento quedaría con opacity 0 para siempre. */
function revealEl(el: HTMLElement, seen: WeakSet<HTMLElement>): void {
  if (seen.has(el)) return;
  seen.add(el);
  const idx = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
  gsap.to(el, {
    opacity: 1,
    y: 0,
    duration: 0.8,
    ease: "power3.out",
    delay: (idx % 6) * 0.06,
    scrollTrigger: { trigger: el, start: "top 92%", once: true },
  });
}

function countEl(el: HTMLElement, seen: WeakSet<HTMLElement>): void {
  if (seen.has(el)) return;
  seen.add(el);
  const end = Number(el.dataset.count);
  if (!Number.isFinite(end)) return;
  const o = { v: 0 };
  gsap.to(o, {
    v: end,
    duration: 1.6,
    ease: "power2.out",
    scrollTrigger: { trigger: el, start: "top 95%", once: true },
    onUpdate: () => {
      el.textContent = Math.round(o.v).toLocaleString("es-MX");
    },
  });
}

/* Revela los .rv y anima los [data-count] dentro de `ref`, incluidos los que aparecen después (datos de la API).
   Se usa una vez por layout. Limpia animaciones y observadores al desmontar. */
export function useReveal(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const reduced = prefersReducedMotion();
    if (!reduced) register();
    const ctx = reduced ? null : gsap.context(() => {}, root);
    const seen = new WeakSet<HTMLElement>();
    let pending = 0;
    const scan = () => {
      pending = 0;
      const rv = root.querySelectorAll<HTMLElement>(".rv");
      if (!ctx) {
        rv.forEach(showNow);
        return;
      }
      ctx.add(() => {
        rv.forEach((el) => revealEl(el, seen));
        root.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => countEl(el, seen));
      });
      ScrollTrigger.refresh();
    };
    scan();
    /* Los .rv nuevos (cambio de ruta, datos que llegan) se procesan en el siguiente cuadro. */
    const mo = new MutationObserver(() => {
      if (!pending) pending = requestAnimationFrame(scan);
    });
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      if (pending) cancelAnimationFrame(pending);
      ctx?.revert();
    };
  }, [ref]);
}
