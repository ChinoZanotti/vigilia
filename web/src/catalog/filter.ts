import type { System } from "@vigilia/shared";
import type { PlaceRecord } from "@vigilia/shared/api";
import { searchCatalog } from "./search.ts";

export type StatusFilter = "all" | "pending" | "visited";
export interface Filters {
  text: string;
  status: StatusFilter;
  landing: boolean;
}
export const NO_FILTERS: Filters = { text: "", status: "all", landing: false };

type Records = ReadonlyMap<string, PlaceRecord> | null;

export const isVisited = (records: NonNullable<Records>, placeId: string) => records.get(placeId)?.visited ?? false;

/** Cantidad de visitados de un sistema, o null si todavía no se conoce el registro. */
export const countVisited = (system: System, records: Records) =>
  records && system.places.filter((place) => isVisited(records, place.id)).length;

/** Sin registro no se puede filtrar por visitado: se muestra todo. */
export function filterCatalog(systems: readonly System[], filters: Filters, records: Records): System[] {
  return searchCatalog(systems, filters.text)
    .map((system) => ({
      ...system,
      places: system.places.filter(
        (place) =>
          (!filters.landing || place.landing) &&
          (!records || filters.status === "all" || isVisited(records, place.id) === (filters.status === "visited")),
      ),
    }))
    .filter((system) => system.places.length > 0);
}
