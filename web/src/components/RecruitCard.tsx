import type { Priority } from "@vigilia/shared";
import { useId } from "react";
import { chargesText, PRIORITY_NAMES, type Counts } from "../crew/text.ts";
import { Icon } from "./Icon.tsx";
import { SectionCounts } from "./SectionCounts.tsx";

interface RecruitCardProps {
  name: string;
  charges: number;
  /** undefined: sin marcar. null: todavía no se sabe. */
  priority: Priority | null | undefined;
  counts: Counts;
  disabled?: boolean;
  onAdd: () => void;
}

/** Una Habilidad que salió en los Reclutas. Muestra datos y no recomienda. */
export function RecruitCard({ name, charges, priority, counts, disabled = false, onAdd }: RecruitCardProps) {
  const id = useId();
  return (
    <li>
      <article className="recruit" aria-labelledby={id}>
        <div className="head">
          <h2 id={id}>{name}</h2>
          <p className="meta">{chargesText(charges)}</p>
        </div>
        <p className="priority" data-priority={priority ?? undefined}>
          {priority === "wanted" && <Icon name="discovery" size={18} />}
          {priority === null ? "Cargando tu prioridad…" : priority ? PRIORITY_NAMES[priority] : "Sin prioridad"}
        </p>
        <SectionCounts counts={counts} label={`Tripulantes con ${name}, por Sección`} />
        <button type="button" className="btn full" aria-haspopup="dialog" disabled={disabled} onClick={onAdd}>
          Reclutar<span className="sr-only">: {name}</span>
        </button>
      </article>
    </li>
  );
}
