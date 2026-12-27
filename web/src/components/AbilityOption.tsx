import { Icon } from "./Icon.tsx";

/** Una Habilidad en una hoja para elegir. Sin `selected`, un toque elige y sigue; con él, se marcan varias. */
export function AbilityOption({ name, selected, onToggle }: { name: string; selected?: boolean; onToggle: () => void }) {
  const single = selected === undefined;
  return (
    <li>
      <button type="button" className="option" aria-pressed={selected} onClick={onToggle}>
        {!single && <i aria-hidden="true">{selected && <Icon name="check" size={16} />}</i>}
        <span>{name}</span>
        {single && <Icon name="next" size={18} />}
      </button>
    </li>
  );
}
