import { systems } from "@vigilia/shared";
import { useMemo, useState } from "react";
import { Badge } from "../components/Badge.tsx";
import { Icon } from "../components/Icon.tsx";
import { SearchBar } from "../components/SearchBar.tsx";
import { searchCatalog } from "./search.ts";

// Vista provisional para revisar el catálogo contra el libro.
// La reemplaza la pantalla Planetas del sistema de diseño (fase 8).
export function CatalogPage() {
  const [text, setText] = useState("");
  const results = useMemo(() => searchCatalog(systems, text), [text]);
  const total = results.reduce((sum, system) => sum + system.places.length, 0);
  return (
    <main className="page">
      <h1>Planetas</h1>
      <SearchBar value={text} onChange={setText} />
      <p className="meta" role="status">
        {total === 1 ? "1 lugar" : `${total} lugares`}
      </p>
      {total === 0 && (
        <div className="empty">
          <Icon name="search" size={40} />
          <h2>No hay lugares que coincidan</h2>
          <button type="button" className="btn" onClick={() => setText("")}>
            Limpiar búsqueda
          </button>
        </div>
      )}
      {results.map((system) => (
        <section key={system.id} aria-labelledby={system.id}>
          <div className="group">
            <h2 id={system.id}>{system.name}</h2>
            <p className="meta">Mapa, pág. {system.page}</p>
          </div>
          <ul className="list">
            {system.places.map((place) => (
              <li key={place.id} className="row">
                <span className="meta">{place.number}</span>
                <span className="name">
                  <span className="code">{place.code}</span>
                  {place.alias && <span className="alias">{place.alias}</span>}
                  {place.landing && <Badge />}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="meta">App no oficial. No afiliada a Awaken Realms</p>
    </main>
  );
}
