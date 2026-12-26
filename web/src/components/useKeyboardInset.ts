import { useLayoutEffect, type RefObject } from "react";

/**
 * El teclado del celular se abre encima de la página sin achicarla, y taparía una hoja apoyada abajo.
 * Deja en `--keyboard` lo que tapa y en `--visible` el alto que queda a la vista.
 */
export function useKeyboardInset(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const view = window.visualViewport;
    const element = ref.current;
    if (!view || !element) return;
    const update = () => {
      // Con la página ampliada con los dedos también se ve menos, pero no hay nada tapado.
      if (view.scale > 1.01) return;
      const page = Math.max(document.documentElement.clientHeight, window.innerHeight);
      element.style.setProperty("--keyboard", `${Math.max(0, page - view.height - view.offsetTop)}px`);
      element.style.setProperty("--visible", `${view.height}px`);
      // Si la hoja no entra entera, que quede a la vista donde se está escribiendo.
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && element.contains(active)) active.scrollIntoView({ block: "nearest" });
    };
    update();
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => {
      view.removeEventListener("resize", update);
      view.removeEventListener("scroll", update);
    };
  }, [ref]);
}
