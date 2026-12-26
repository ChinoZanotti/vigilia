import { Badge } from "./Badge.tsx";
import { Icon } from "./Icon.tsx";
import { VisitedMark } from "./VisitedMark.tsx";

interface PlanetRowProps {
  code: string;
  alias: string | null;
  landing: boolean;
  /** null: todavía no se sabe. */
  visited: boolean | null;
  hasNote: boolean;
}

export function PlanetRow({ code, alias, landing, visited, hasNote }: PlanetRowProps) {
  return (
    <li className="row">
      <VisitedMark visited={visited} />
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
    </li>
  );
}
