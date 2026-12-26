import { systems, type System } from "@vigilia/shared";
import type { PlaceRecord } from "@vigilia/shared/api";
import { searchCatalog } from "./search.ts";

export type StatusFilter = "all" | "unvisited" | "visited";
export interface Filters {
  text: string;
  status: StatusFilter;
  landing: boolean;
  /** Lugares recién marcados: siguen a la vista hasta cambiar de filtro. */
  kept: ReadonlySet<string>;
}
export const NO_FILTERS: Filters = { text: "", status: "all", landing: false, kept: new Set() };

export const TOTAL_PLACES = systems.reduce((sum, system) => sum + system.places.length, 0);

type Records = ReadonlyMap<string, PlaceRecord> | null;

export const isVisited = (records: NonNullable<Records>, placeId: string) => records.get(placeId)?.visited ?? false;

/** «Nada pendiente»: solo cuenta sobre un visitado. */
export const isDone = (records: NonNullable<Records>, placeId: string) => isVisited(records, placeId) && (records.get(placeId)?.done ?? false);

/** Cantidad de visitados de un sistema, o null si todavía no se conoce el registro. */
export const countVisited = (system: System, records: Records) =>
  records && system.places.filter((place) => isVisited(records, place.id)).length;

/** Sin registro no se puede filtrar por visitado: se muestra todo. */
export function filterCatalog(catalog: readonly System[], filters: Filters, records: Records): System[] {
  return searchCatalog(catalog, filters.text)
    .map((system) => ({
      ...system,
      places: system.places.filter(
        (place) =>
          (!filters.landing || place.landing) &&
          (!records || filters.status === "all" || filters.kept.has(place.id) || isVisited(records, place.id) === (filters.status === "visited")),
      ),
    }))
    .filter((system) => system.places.length > 0);
}
