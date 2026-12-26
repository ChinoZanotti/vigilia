import type { Place, System } from "@vigilia/shared";

/** Quita mayúsculas, acentos, espacios, guiones, barras y comillas. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\p{M}\s\p{Pd}/«»"']/gu, "")
    .toLowerCase();
}

function matches(place: Place, system: System, query: string): boolean {
  return [place.code + (place.alias ?? ""), system.name].some((text) => normalize(text).includes(query));
}

/** Devuelve los sistemas con los lugares que coinciden, sin los que quedan vacíos. */
export function searchCatalog(systems: readonly System[], text: string): System[] {
  const query = normalize(text);
  return systems
    .map((system) => ({ ...system, places: system.places.filter((place) => matches(place, system, query)) }))
    .filter((system) => system.places.length > 0);
}
