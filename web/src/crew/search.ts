import type { Ability } from "@vigilia/shared";
import { normalize } from "../catalog/search.ts";

/** Dos cartas salieron con erratas: quien las tenga en la mano las busca como las lee. */
const misprints: Record<string, string> = { h13: "Dinámique", h26: "Protectore" };

/** «Abnegado/a» se encuentra también como «abnegado» y «abnegada»; «Buscador/a», como «buscadora». */
function forms({ id, name }: Ability): string[] {
  const first = name.replace(/\/a$/, "");
  const second = first === name ? name : `${first.replace(/o$/, "")}a`;
  return [name, first, second, misprints[id] ?? name];
}

/** Las Habilidades que coinciden, en el orden del catálogo. */
export function searchAbilities(abilities: readonly Ability[], text: string): Ability[] {
  const query = normalize(text);
  return abilities.filter((ability) => forms(ability).some((form) => normalize(form).includes(query)));
}
