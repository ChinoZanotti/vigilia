import { systems, type Place, type System } from "@vigilia/shared";

/** Código y nombre: los códigos se repiten. */
export const fullName = (place: Pick<Place, "code" | "alias">) => place.code + (place.alias ? ` ${place.alias}` : "");

const names = new Map(systems.flatMap((system) => system.places.map((place) => [place.id, fullName(place)])));
export const placeName = (id: string) => names.get(id) ?? "ese lugar";

export function findPlace(id: string): { place: Place; system: System } | null {
  for (const system of systems) {
    const place = system.places.find((candidate) => candidate.id === id);
    if (place) return { place, system };
  }
  return null;
}

const plain = (text: string) => text.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("es");
/** Para confirmar un borrado: el teclado del celular cambia mayúsculas y agrega espacios. */
export const sameName = (typed: string, name: string) => plain(typed) === plain(name);
