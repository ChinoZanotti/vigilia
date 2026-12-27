import type { CrewMember } from "@vigilia/shared/api";
import { Icon } from "./Icon.tsx";

/** Un tripulante en la lista de su Sección. Se toca para cambiarlo o quitarlo. Dos iguales son dos filas. */
export function CrewCard({ name, rank, onOpen }: { name: string; rank: CrewMember["rank"]; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="crew-card" aria-haspopup="dialog" onClick={onOpen}>
        <span className="name">
          {name}
          <small>Escalafón {rank}</small>
        </span>
        <Icon name="edit" size={18} />
      </button>
    </li>
  );
}
