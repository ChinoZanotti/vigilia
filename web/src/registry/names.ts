import { systems, type Place } from "@vigilia/shared";

/** Código y nombre: los códigos se repiten. */
export const fullName = (place: Pick<Place, "code" | "alias">) => place.code + (place.alias ? ` ${place.alias}` : "");

const names = new Map(systems.flatMap((system) => system.places.map((place) => [place.id, fullName(place)])));
export const placeName = (id: string) => names.get(id) ?? "ese lugar";

const plain = (text: string) => text.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("es");
/** Para confirmar un borrado: el teclado del celular cambia mayúsculas y agrega espacios. */
export const sameName = (typed: string, name: string) => plain(typed) === plain(name);
