import { PRIORITIES, type Priority } from "@vigilia/shared";
import { chargesText, PRIORITY_NAMES } from "../crew/text.ts";
import { SegmentedControl } from "./SegmentedControl.tsx";
import { Unknown } from "./Unknown.tsx";

const options = PRIORITIES.map((id) => ({ id, label: PRIORITY_NAMES[id] }));

interface AbilityRowProps {
  name: string;
  charges: number;
  /** Tripulantes de la campaña activa que la tienen. null: todavía no se sabe. */
  total: number | null;
  /** undefined: sin marcar. null: todavía no se sabe. */
  priority: Priority | null | undefined;
  disabled?: boolean;
  onChange: (priority: Priority | undefined) => void;
}

/** Una Habilidad con su prioridad, que es de la cuenta y vale para todas las campañas. */
export function AbilityRow({ name, charges, total, priority, disabled = false, onChange }: AbilityRowProps) {
  return (
    <li className="ability">
      <div className="head">
        <h2>{name}</h2>
        <p className="meta">
          {`${chargesText(charges)} · ${total === 0 ? "No está en tu tripulación" : `En tu tripulación: ${total ?? ""}`}`}
          {total === null && <Unknown />}
        </p>
      </div>
      <SegmentedControl
        label={`Prioridad de ${name}`}
        clearable
        options={options}
        value={priority ?? undefined}
        disabled={disabled || priority === null}
        onChange={onChange}
      />
    </li>
  );
}
