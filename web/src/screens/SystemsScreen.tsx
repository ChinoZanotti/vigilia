import { systems } from "@vigilia/shared";
import { useShell } from "../app/Shell.tsx";
import { countVisited, NO_FILTERS } from "../catalog/filter.ts";
import { ProgressBar } from "../components/ProgressBar.tsx";
import { SystemCard } from "../components/SystemCard.tsx";
import { Screen } from "./Screen.tsx";

const TOTAL = systems.reduce((sum, system) => sum + system.places.length, 0);

export function SystemsScreen() {
  const { registry, setFilters } = useShell();
  const { records } = registry;
  const visited = records && systems.reduce((sum, system) => sum + (countVisited(system, records) ?? 0), 0);
  return (
    <Screen title="Sistemas">
      <ProgressBar value={visited} total={TOTAL} label="Visitados en la campaña" />
      <ul className="cards">
        {systems.map((system) => (
          <SystemCard
            key={system.id}
            to={{ pathname: "/", hash: `#${system.id}` }}
            // Con un filtro puesto, el grupo podría no estar en la lista.
            onClick={() => setFilters(NO_FILTERS)}
            name={system.name}
            page={system.page}
            visited={countVisited(system, records)}
            total={system.places.length}
          />
        ))}
      </ul>
    </Screen>
  );
}
