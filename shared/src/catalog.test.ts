import { describe, expect, it } from "vitest";
import { systems } from "./index.ts";

const places = systems.flatMap((system) => system.places);

describe("catálogo", () => {
  it("tiene 21 sistemas, 72 lugares y 18 aterrizajes", () => {
    expect(systems).toHaveLength(21);
    expect(places).toHaveLength(72);
    expect(places.filter((place) => place.landing)).toHaveLength(18);
  });

  it("cubre las páginas 2 a 22 en orden", () => {
    expect(systems.map((system) => system.page)).toEqual(Array.from({ length: 21 }, (_, i) => i + 2));
  });

  it("numera los lugares de cada sistema desde 1", () => {
    for (const system of systems) {
      expect(system.places.map((place) => place.number)).toEqual(system.places.map((_, i) => i + 1));
    }
  });

  it("no repite ids ni nombres completos, aunque se repitan códigos", () => {
    const ids = [...systems.map((system) => system.id), ...places.map((place) => place.id)];
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(places.map((place) => `${place.code}|${place.alias ?? ""}`)).size).toBe(72);
    expect(new Set(places.map((place) => place.code)).size).toBeLessThan(72);
  });

  // Si esta prueba falla, no actualices la copia sin revisar: cambiar un id
  // deja sin dueño las notas ya guardadas.
  it("conserva los ids publicados", () => {
    expect(places.map((place) => `${place.id} ${place.code}${place.alias ? ` | ${place.alias}` : ""}`)).toMatchSnapshot();
  });
});
