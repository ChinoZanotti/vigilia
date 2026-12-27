interface FilterChipsProps<Id extends string> {
  label: string;
  /** Excluyentes entre sí. */
  options: { id: Id; label: string; disabled?: boolean }[];
  value: Id;
  onChange: (id: Id) => void;
  /** Filtro aparte, que se combina con cualquiera de los otros. */
  toggle: { label: string; pressed: boolean; disabled?: boolean };
  onToggle: () => void;
}

export function FilterChips<Id extends string>({ label, options, value, onChange, toggle, onToggle }: FilterChipsProps<Id>) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="chip"
          disabled={option.disabled}
          aria-pressed={option.id === value}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
      <button type="button" className="chip" disabled={toggle.disabled} aria-pressed={toggle.pressed} onClick={onToggle}>
        {toggle.label}
      </button>
    </div>
  );
}
