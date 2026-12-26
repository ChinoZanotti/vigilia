interface ProgressBarProps {
  /** null: todavía no se sabe. */
  value: number | null;
  total: number;
  /** Nombre para el lector de pantalla. */
  label: string;
  caption?: string;
}

export function ProgressBar({ value, total, label, caption = label }: ProgressBarProps) {
  return (
    <div>
      <div className="split meta" aria-hidden="true">
        <span>{caption}</span>
        <span>{`${value ?? "—"} de ${total}`}</span>
      </div>
      <div
        className="bar"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value === null ? "Cargando" : `${value} de ${total}`}
      >
        <i style={{ width: `${(100 * (value ?? 0)) / total}%` }} />
      </div>
    </div>
  );
}
