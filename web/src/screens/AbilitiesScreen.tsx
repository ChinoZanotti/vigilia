import { abilities } from "@vigilia/shared";
import { useState } from "react";
import { useShell } from "../app/Shell.tsx";
import { AbilityRow } from "../components/AbilityRow.tsx";
import { EmptyState } from "../components/EmptyState.tsx";
import { FilterChips } from "../components/FilterChips.tsx";
import { SearchBar } from "../components/SearchBar.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { searchAbilities } from "../crew/search.ts";
import { Screen } from "./Screen.tsx";

const NOTHING: ReadonlySet<string> = new Set();

/** Todas las Habilidades, con la prioridad que les puso el jugador. */
export function AbilitiesScreen() {
  const { crewRegistry } = useShell();
  const { crew, priorities, blocked, prioritize } = crewRegistry;
  const [text, setText] = useState("");
  const [onlyWanted, setOnlyWanted] = useState(false);
  const [missing, setMissing] = useState(false);
  /** Las que se tocaron con el filtro puesto: siguen en su sitio hasta cambiarlo. */
  const [kept, setKept] = useState(NOTHING);
  const total = (id: string) => crew?.filter(({ abilityId }) => abilityId === id).length ?? null;
  const shown = searchAbilities(abilities, text).filter(
    ({ id }) => (!onlyWanted || !priorities || priorities.get(id) === "wanted" || kept.has(id)) && (!missing || !crew || total(id) === 0),
  );
  return (
    <Screen title="Habilidades" header={<TopBar title="Habilidades" subtitle="Tu prioridad vale para todas tus campañas" back="/tripulacion" />}>
      <SearchBar label="Buscar Habilidad" placeholder="Buscar Habilidad" value={text} onChange={setText} />
      <FilterChips
        label="Filtrar Habilidades"
        options={[
          { id: "all", label: "Todas" },
          { id: "wanted", label: "La busco", disabled: !priorities },
        ]}
        value={onlyWanted && priorities ? "wanted" : "all"}
        onChange={(id) => {
          setOnlyWanted(id === "wanted");
          setKept(NOTHING);
        }}
        toggle={{ label: "No está en tu tripulación", pressed: missing && crew !== null, disabled: !crew }}
        onToggle={() => setMissing(!missing)}
      />
      <p className="meta" role="status">
        {shown.length === 1 ? "1 Habilidad" : `${shown.length} Habilidades`}
      </p>
      {shown.length === 0 ? (
        <EmptyState
          icon="search"
          title="No hay Habilidades que coincidan"
          actionLabel={text.trim() ? "Limpiar búsqueda" : "Quitar filtros"}
          onAction={() => {
            if (text.trim()) {
              setText("");
              return;
            }
            setOnlyWanted(false);
            setMissing(false);
            setKept(NOTHING);
          }}
        />
      ) : (
        <ul className="list">
          {shown.map(({ id, name, charges }) => (
            <AbilityRow
              key={id}
              name={name}
              charges={charges}
              total={total(id)}
              priority={priorities ? priorities.get(id) : null}
              disabled={blocked !== null}
              onChange={(priority) => {
                setKept(new Set([...kept, id]));
                prioritize(id, priority);
              }}
            />
          ))}
        </ul>
      )}
    </Screen>
  );
}
