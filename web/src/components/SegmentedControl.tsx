interface SegmentedControlProps<Id extends string | number> {
  label: string;
  options: readonly { id: Id; label: string }[];
  value: Id | undefined;
  disabled?: boolean;
}

type Change<Id> =
  | { clearable?: false; onChange: (id: Id) => void }
  /** Tocar la elegida la quita. */
  | { clearable: true; onChange: (id: Id | undefined) => void };

/** Elegir una entre dos o tres opciones cortas. */
export function SegmentedControl<Id extends string | number>(props: SegmentedControlProps<Id> & Change<Id>) {
  const { label, options, value, disabled } = props;
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(({ id, label: text }) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          aria-pressed={id === value}
          onClick={() => {
            if (props.clearable) props.onChange(id === value ? undefined : id);
            else props.onChange(id);
          }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
