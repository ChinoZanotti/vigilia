import { useLayoutEffect, useRef } from "react";

/** Si el bloque desaparece con el foco adentro, lo pasa al título: si no, se perdería. */
export function useFocusFallback<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const block = ref.current;
    return () => {
      if (block?.contains(document.activeElement)) document.querySelector("h1")?.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}
