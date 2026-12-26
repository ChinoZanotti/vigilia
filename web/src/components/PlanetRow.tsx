import { Link } from "react-router";
import { Badge } from "./Badge.tsx";
import { Icon } from "./Icon.tsx";
import { VisitedToggle } from "./VisitedToggle.tsx";

interface PlanetRowProps {
  id: string;
  code: string;
  alias: string | null;
  landing: boolean;
  /** null: todavía no se sabe. */
  visited: boolean | null;
  hasNote: boolean;
  disabled: boolean;
  onToggle: () => void;
}

export function PlanetRow({ id, code, alias, landing, visited, hasNote, disabled, onToggle }: PlanetRowProps) {
  return (
    <li className="row">
      <VisitedToggle
        id={`visitado-${id}`}
        name={alias ? `${code}, ${alias}` : code}
        visited={visited}
        disabled={disabled}
        onToggle={onToggle}
      />
      <Link className="open" id={`lugar-${id}`} to={`/lugares/${id}`} state={{ inside: true }}>
        <span className="name">
          <span className="code">{code}</span>
          {alias && <span className="alias">{alias}</span>}
          {(landing || hasNote) && (
            <span className="tags">
              {landing && <Badge />}
              {hasNote && (
                <span className="tags meta">
                  <Icon name="note" size={16} />
                  Con nota
                </span>
              )}
            </span>
          )}
        </span>
        <Icon name="next" />
      </Link>
    </li>
  );
}
