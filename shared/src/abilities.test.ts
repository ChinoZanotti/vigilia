import { expect, it } from "vitest";
import { abilities } from "./index.ts";

it("no repite ids ni nombres, y va en orden alfabético", () => {
  const names = abilities.map((ability) => ability.name);
  expect(new Set(abilities.map((ability) => ability.id)).size).toBe(abilities.length);
  expect(new Set(names).size).toBe(names.length);
  expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b, "es")));
});

// El efecto es texto del juego: no se publica.
it("lleva solo id, nombre y Cargas iniciales", () => {
  for (const ability of abilities) {
    expect(Object.keys(ability).sort()).toEqual(["charges", "id", "name"]);
    expect(ability.id).toMatch(/^h\d{2}$/);
    expect(ability.charges).toBeGreaterThan(0);
  }
});
