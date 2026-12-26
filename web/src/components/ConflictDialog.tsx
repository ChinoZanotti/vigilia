import type { Resolution } from "../registry/notes.ts";
import { Sheet } from "./Sheet.tsx";

interface ConflictDialogProps {
  mine: string;
  theirs: string;
  onResolve: (choice: Resolution) => void;
  onClose: () => void;
}

const OPTIONS: readonly [Resolution, string][] = [
  ["mine", "Usar la de este teléfono"],
  ["theirs", "Usar la guardada"],
  ["merge", "Juntar las dos"],
];

/** La nota cambió en otro dispositivo: se ven las dos versiones y elige el usuario. */
export function ConflictDialog({ mine, theirs, onResolve, onClose }: ConflictDialogProps) {
  return (
    <Sheet
      title="Hay dos versiones de tu nota"
      text="La cambiaste en otro dispositivo. Elegí con cuál seguir."
      cancelLabel="Decidir después"
      onCancel={onClose}
    >
      <Version title="La de este teléfono" text={mine} />
      <Version title="La guardada" text={theirs} />
      <div className="stack">
        {OPTIONS.map(([choice, label]) => (
          <button key={choice} type="button" className="btn full" onClick={() => onResolve(choice)}>
            {label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function Version({ title, text }: { title: string; text: string }) {
  return (
    <div className="version">
      <strong>{title}</strong>
      {/* Con el foco se puede desplazar con el teclado si es larga. */}
      <p tabIndex={0}>{text || "Sin texto"}</p>
    </div>
  );
}
