import { abilities } from "@vigilia/shared";
import { expect, it } from "vitest";
import { searchAbilities } from "./search.ts";

const find = (text: string) => searchAbilities(abilities, text).map((ability) => ability.name);

it.each([
  ["abnegado", "Abnegado/a"],
  ["Abnegada", "Abnegado/a"],
  ["abnegado/a", "Abnegado/a"],
  ["buscador", "Buscador/a"],
  ["buscadora", "Buscador/a"],
  ["bien entrenada", "Bien entrenado/a"],
  ["METODICA", "Metódico/a"],
  ["dinamica", "Dinámico/a"],
  ["prevision", "Previsión"],
])("«%s» encuentra %s", (text, name) => {
  expect(find(text)).toEqual([name]);
});

it("encuentra las cartas con erratas como están impresas", () => {
  expect(find("Dinámique")).toEqual(["Dinámico/a"]);
  expect(find("Protectore")).toEqual(["Protector/a"]);
});

it("encuentra todas por cada una de sus formas", () => {
  for (const { name } of abilities) {
    const first = name.replace("/a", "");
    for (const form of [name, first, name.includes("/") ? first.replace(/o$/, "") + "a" : name]) expect(find(form)).toContain(name);
  }
});

it("sin texto muestra todas, y lo que no existe no encuentra nada", () => {
  expect(find("  ")).toHaveLength(abilities.length);
  expect(find("zzz")).toEqual([]);
});
