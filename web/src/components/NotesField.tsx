import { LIMITS } from "@vigilia/shared/limits";
import { useId, type ReactNode } from "react";
import { Icon, Spinner } from "./Icon.tsx";
import { useFocusFallback } from "./useFocusFallback.ts";

export type NoteStatus = "loading" | "unavailable" | "idle" | "pending" | "saved" | "offline" | "error" | "conflict";

interface NotesFieldProps {
  value: string;
  status: NoteStatus;
  /** Motivo de la falla, si se conoce. */
  message?: string | undefined;
  disabled?: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
  /** Sin esto, insistir no sirve y no se ofrece. */
  onRetry?: (() => void) | undefined;
  onResolve: () => void;
}

const TEXTS: Record<Exclude<NoteStatus, "idle">, string> = {
  loading: "Cargando tu nota…",
  unavailable: "No pudimos cargar tu nota.",
  pending: "Guardando…",
  saved: "Guardado",
  offline: "Sin conexión. Queda en este teléfono.",
  error: "No se pudo guardar. Tu texto sigue acá.",
  conflict: "Sin guardar: hay dos versiones.",
};
const ICONS: Partial<Record<NoteStatus, ReactNode>> = {
  pending: <Spinner size={16} />,
  saved: <Icon name="check" size={16} />,
  offline: <Icon name="offline" size={16} />,
};
const number = (value: number) => value.toLocaleString("es", { useGrouping: "always" });

/** Nota de un lugar. Se guarda sola y siempre dice en qué estado está. */
export function NotesField({ value, status, message, disabled = false, onChange, onBlur, onRetry, onResolve }: NotesFieldProps) {
  const id = useId();
  const over = value.length - LIMITS.notes;
  const text = message ?? (status === "idle" ? "" : TEXTS[status]);
  const bad = over > 0 || ["unavailable", "error", "conflict"].includes(status);
  // Lo de siempre no se anuncia: interrumpiría a cada rato a quien escribe con lector de pantalla.
  const spoken = over > 0 ? "Te pasaste del límite. Acortá la nota para guardarla." : ["pending", "loading"].includes(status) ? "" : text;
  return (
    <div className="notes">
      <span className="sr-only" role="status">
        {spoken}
      </span>
      <label htmlFor={id}>Tus notas</label>
      <textarea
        id={id}
        value={value}
        disabled={disabled || status === "loading" || status === "unavailable"}
        aria-invalid={over > 0 || undefined}
        aria-describedby={`${id}-estado`}
        placeholder="Qué encontraste, qué falta, qué llevar la próxima vez"
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      />
      <div className="foot">
        <span id={`${id}-estado`} className={bad ? "msg bad" : `msg ${status}`}>
          {over > 0 ? (
            `Te pasaste por ${number(over)} ${over === 1 ? "carácter" : "caracteres"}. Acortá la nota para guardarla.`
          ) : (
            <>
              {ICONS[status]}
              {text}
            </>
          )}
        </span>
        {value.length >= LIMITS.notes * 0.9 && (
          <span>
            {number(value.length)} / {number(LIMITS.notes)}
          </span>
        )}
        {(status === "error" || status === "unavailable") && over <= 0 && onRetry && (
          <Retry onClick={onRetry} />
        )}
        {status === "conflict" && over <= 0 && (
          <button type="button" className="btn" aria-haspopup="dialog" onClick={onResolve}>
            Resolver
          </button>
        )}
      </div>
    </div>
  );
}

/** Al reintentar desaparece: el foco pasa al título en vez de perderse. */
function Retry({ onClick }: { onClick: () => void }) {
  const button = useFocusFallback<HTMLButtonElement>();
  return (
    <button ref={button} type="button" className="btn" onClick={onClick}>
      Reintentar
    </button>
  );
}
