import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { useSlow } from "../api/status.ts";
import { Icon, Spinner } from "./Icon.tsx";
import { useKeyboardInset } from "./useKeyboardInset.ts";

interface SheetProps {
  title: string;
  text?: string;
  children?: ReactNode;
  cancelLabel?: string;
  /** Sin esto, la hoja solo se cierra. */
  confirm?: { label: string; busyLabel: string; disabled?: boolean; run: () => void };
  /** Acción destructiva: el foco empieza en Cancelar. */
  danger?: boolean;
  /** Contenido largo: los botones quedan a la vista abajo y el foco empieza en el título, para no abrir el teclado. */
  stickyActions?: boolean;
  /** Acción aparte, antes de los botones. */
  extra?: ReactNode;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
}

/** Hoja modal. Se abre al montarse y, al desmontarse, devuelve el foco a donde estaba. */
export function Sheet({
  title,
  text,
  children,
  cancelLabel = "Cancelar",
  confirm,
  danger = false,
  stickyActions = false,
  extra,
  busy = false,
  error,
  onCancel,
}: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  const slow = useSlow(busy);
  useKeyboardInset(dialog);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    if (danger) cancel.current?.focus();
    else if (stickyActions) heading.current?.focus();
    return () => {
      element?.close();
      // Lo que abrió la hoja puede haber desaparecido, como la fila de una campaña borrada.
      setTimeout(() => {
        if (document.activeElement === document.body) document.querySelector("h1")?.focus({ preventScroll: true });
      });
    };
  }, [danger, stickyActions]);
  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby={`${id}-titulo`}
      aria-describedby={text ? `${id}-texto` : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      // El navegador puede cerrarla por su cuenta si se insiste con Escape.
      onClose={() => {
        if (!dialog.current?.open) onCancel();
      }}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !confirm?.disabled) confirm?.run();
        }}
      >
        <h2 ref={heading} id={`${id}-titulo`} tabIndex={stickyActions ? -1 : undefined}>
          {title}
        </h2>
        {text && <p id={`${id}-texto`}>{text}</p>}
        {children}
        {error && (
          <p className="error" role="alert">
            <Icon name="warning" size={18} />
            {error}
          </p>
        )}
        <div role="status">{slow && <p className="hint">El servidor está despertando, puede tardar un minuto.</p>}</div>
        {extra}
        <div className={stickyActions ? "actions sticky" : "actions"}>
          <button ref={cancel} type="button" className="btn" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </button>
          {confirm && (
            <button
              type="submit"
              className={danger ? "btn danger" : "btn primary"}
              disabled={confirm.disabled}
              // Sigue enfocable mientras espera, para no perder el foco.
              aria-disabled={busy || undefined}
            >
              {busy && <Spinner size={18} />}
              {busy ? confirm.busyLabel : confirm.label}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
