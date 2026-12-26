import { systems } from "@vigilia/shared";
import { useMemo } from "react";
import { useShell } from "../app/Shell.tsx";
import { countVisited, filterCatalog, isVisited, NO_FILTERS, type StatusFilter } from "../catalog/filter.ts";
import { EmptyState } from "../components/EmptyState.tsx";
import { FilterChips } from "../components/FilterChips.tsx";
import { PlanetRow } from "../components/PlanetRow.tsx";
import { SearchBar } from "../components/SearchBar.tsx";
import { SystemHeader } from "../components/SystemCard.tsx";
import { Screen } from "./Screen.tsx";

export function PlanetsScreen() {
  const { registry, filters, setFilters } = useShell();
  const { records } = registry;
  const results = useMemo(() => filterCatalog(systems, filters, records), [filters, records]);
  const total = results.reduce((sum, system) => sum + system.places.length, 0);
  const onlyStatus = !filters.text.trim() && !filters.landing;
  return (
    <Screen title="Planetas">
      <SearchBar value={filters.text} onChange={(text) => setFilters({ ...filters, text })} />
      <FilterChips<StatusFilter>
        label="Filtrar lugares"
        options={[
          { id: "all", label: "Todos" },
          { id: "pending", label: "Pendientes", disabled: !records },
          { id: "visited", label: "Visitados", disabled: !records },
        ]}
        value={records ? filters.status : "all"}
        onChange={(status) => setFilters({ ...filters, status, kept: NO_FILTERS.kept })}
        toggle={{ label: "Aterrizaje", pressed: filters.landing }}
        onToggle={() => setFilters({ ...filters, landing: !filters.landing })}
      />
      <p className="meta" role="status">
        {total === 1 ? "1 lugar" : `${total} lugares`}
      </p>
      {total === 0 &&
        (onlyStatus ? (
          <EmptyState
            title={filters.status === "visited" ? "Todavía no marcaste ningún lugar" : "Ya visitaste todo"}
            actionLabel="Ver todos"
            onAction={() => setFilters(NO_FILTERS)}
          />
        ) : (
          <EmptyState
            icon="search"
            title="No hay lugares que coincidan"
            actionLabel={filters.text.trim() ? "Limpiar búsqueda" : "Quitar filtros"}
            onAction={() => setFilters(NO_FILTERS)}
          />
        ))}
      {results.map((system) => {
        const complete = systems.find(({ id }) => id === system.id) ?? system;
        return (
          <section key={system.id} aria-labelledby={`${system.id}-nombre`}>
            <SystemHeader
              id={system.id}
              name={system.name}
              page={system.page}
              visited={countVisited(complete, records)}
              total={complete.places.length}
            />
            <ul className="list">
              {system.places.map((place) => (
                <PlanetRow
                  key={place.id}
                  id={place.id}
                  code={place.code}
                  alias={place.alias}
                  landing={place.landing}
                  visited={records && isVisited(records, place.id)}
                  hasNote={Boolean(records?.get(place.id)?.notes)}
                  disabled={!registry.canSave}
                  onToggle={() => {
                    if (!records) return;
                    setFilters({ ...filters, kept: new Set([...filters.kept, place.id]) });
                    registry.mark(place.id, !isVisited(records, place.id));
                  }}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </Screen>
  );
}
