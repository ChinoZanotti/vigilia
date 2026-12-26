import { Icon } from "./Icon.tsx";

interface VisitedToggleProps {
  id: string;
  /** Código y nombre: los códigos se repiten. */
  name: string;
  /** null: todavía no se sabe. Nunca se muestra como "no visitado". */
  visited: boolean | null;
  disabled: boolean;
  onToggle: () => void;
}

export function VisitedToggle({ id, name, visited, disabled, onToggle }: VisitedToggleProps) {
  const unknown = visited === null;
  return (
    <button
      type="button"
      id={id}
      className="check"
      aria-pressed={visited ?? undefined}
      aria-label={`${unknown ? "Estado sin cargar" : "Visitado"}: ${name}`}
      disabled={disabled || unknown}
      onClick={onToggle}
    >
      <span data-state={unknown ? "unknown" : visited ? "visited" : "unvisited"}>{visited && <Icon name="check" />}</span>
    </button>
  );
}
