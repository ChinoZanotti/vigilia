import { useId, useRef, type ReactNode } from "react";
import { Icon } from "./Icon.tsx";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  /** Adentro de una hoja, que ya es un formulario: Enter no la envía. */
  inSheet?: boolean;
}

export function SearchBar({
  value,
  onChange,
  label = "Buscar por lugar o sistema",
  placeholder = "Buscar lugar o sistema",
  inSheet = false,
}: SearchBarProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const field: ReactNode = (
      <div className="field">
        <label htmlFor={id}>
          <Icon name="search" />
          <span className="sr-only">{label}</span>
        </label>
        <input
          ref={input}
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={value}
          onKeyDown={(event) => {
            if (!inSheet || event.key !== "Enter") return;
            event.preventDefault();
            input.current?.blur();
          }}
          onChange={(event) => onChange(event.target.value)}
        />
        {value && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Limpiar búsqueda"
            onClick={() => {
              onChange("");
              input.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </div>
  );
  if (inSheet) return <div role="search">{field}</div>;
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        input.current?.blur();
      }}
    >
      {field}
    </form>
  );
}
