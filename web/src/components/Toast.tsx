import { useEffect, useLayoutEffect, useRef } from "react";
import { useFocusFallback } from "./useFocusFallback.ts";

export interface ToastMessage {
  text: string;
  action?: { label: string; run: () => void };
}

interface ToastProps {
  /** `key` cambia en cada aviso, para reiniciar el reloj aunque el texto sea igual. */
  message: (ToastMessage & { key: number }) | null;
  onClose: () => void;
}

/** El token, en milisegundos. Al compilar, 6000ms pasa a escribirse 6s. */
function duration(): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue("--duration-toast").trim();
  return parseFloat(value) * (value.endsWith("ms") ? 1 : 1_000) || 6_000;
}

/** Aviso breve sobre la barra inferior. Queda siempre montado, para que el lector de pantalla anuncie el cambio. */
export function Toast({ message, onClose }: ToastProps) {
  const slot = useRef<HTMLDivElement>(null);
  const key = message?.key;
  // Con letra grande y un nombre largo ocupa varios renglones: la página reserva ese alto (base.css).
  useLayoutEffect(() => {
    const page = document.documentElement.style;
    if (key === undefined || !slot.current) return;
    page.setProperty("--toast", `${slot.current.offsetHeight}px`);
    return () => {
      page.removeProperty("--toast");
    };
  }, [key]);
  useEffect(() => {
    const element = slot.current;
    if (key === undefined || !element) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pause = () => clearTimeout(timer);
    const start = () => {
      pause();
      timer = setTimeout(onClose, duration());
    };
    // Mientras se lo toca o tiene el foco, no se va.
    if (!element.contains(document.activeElement)) start();
    element.addEventListener("pointerenter", pause);
    element.addEventListener("focusin", pause);
    for (const event of ["pointerleave", "pointercancel", "focusout"]) element.addEventListener(event, start);
    return () => {
      pause();
      element.removeEventListener("pointerenter", pause);
      element.removeEventListener("focusin", pause);
      for (const event of ["pointerleave", "pointercancel", "focusout"]) element.removeEventListener(event, start);
    };
  }, [key, onClose]);

  return (
    <div className="toast-slot" ref={slot}>
      <div className={message ? "toast" : undefined}>
        <span role="status">{message && <span key={message.key}>{message.text}</span>}</span>
        {message?.action && (
          <Action
            label={message.action.label}
            onClick={() => {
              onClose();
              message.action?.run();
            }}
          />
        )}
      </div>
    </div>
  );
}

function Action({ label, onClick }: { label: string; onClick: () => void }) {
  const button = useFocusFallback<HTMLButtonElement>();
  return (
    <button ref={button} type="button" onClick={onClick}>
      {label}
    </button>
  );
}
