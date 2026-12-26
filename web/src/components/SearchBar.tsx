import { useId, useRef } from "react";
import { Icon } from "./Icon.tsx";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
}

export function SearchBar({ value, onChange }: SearchBarProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        input.current?.blur();
      }}
    >
      <div className="field">
        <label htmlFor={id}>
          <Icon name="search" />
          <span className="sr-only">Buscar por lugar o sistema</span>
        </label>
        <input
          ref={input}
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Buscar lugar o sistema"
          value={value}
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
    </form>
  );
}
