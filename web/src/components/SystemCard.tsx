import { Link, type To } from "react-router";
import { Icon } from "./Icon.tsx";
import { ProgressBar } from "./ProgressBar.tsx";

interface SystemProps {
  name: string;
  page: number;
  /** null: todavía no se sabe. */
  visited: number | null;
  total: number;
}

/** Tarjeta de la pantalla Sistemas. Se toca entera. */
export function SystemCard({ name, page, visited, total, to, onClick }: SystemProps & { to: To; onClick: () => void }) {
  return (
    <li className="card">
      <div className="head">
        <Icon name="system" size={28} />
        <div className="name">
          <h2>
            <Link to={to} onClick={onClick}>
              {name}
            </Link>
          </h2>
          <p className="meta">Mapa, pág. {page}</p>
        </div>
        <Icon name="next" />
      </div>
      <ProgressBar value={visited} total={total} label={`Visitados en ${name}`} caption="Visitados" />
    </li>
  );
}

/** Encabezado de grupo en Planetas. */
export function SystemHeader({ id, name, page, visited, total }: SystemProps & { id: string }) {
  return (
    <div className="group" id={id}>
      <div className="name">
        <h2 id={`${id}-nombre`} tabIndex={-1}>
          {name}
        </h2>
        <p className="meta">Mapa, pág. {page}</p>
      </div>
      <p className="meta">
        {`${visited ?? "—"} de ${total}`}
        <span className="sr-only"> visitados</span>
      </p>
    </div>
  );
}
