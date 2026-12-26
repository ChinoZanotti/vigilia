import { systems } from "@vigilia/shared";
import { describe, expect, it } from "vitest";
import { normalize, searchCatalog } from "./search.ts";

const ids = (text: string) => searchCatalog(systems, text).flatMap((system) => system.places.map((place) => place.id));

describe("búsqueda", () => {
  it("sin texto devuelve todo", () => {
    expect(ids("")).toHaveLength(72);
    expect(ids("   ")).toHaveLength(72);
  });

  it.each(["K3-569", "k3 569", "k3569", "K3–569"])("encuentra K3-569 escrito como %s", (text) => {
    expect(ids(text)).toEqual(["s20-1", "s20-2", "s20-3", "s20-4"]);
  });

  it("ignora acentos y comillas", () => {
    expect(ids("pelucido")).toEqual(["s03-3"]);
    expect(ids("SEÑAL NO")).toEqual(["s02-1"]);
  });

  it("ignora barras", () => {
    expect(ids("lf 122 45")).toEqual(["s19-3"]);
  });

  it("busca por sistema", () => {
    expect(ids("ojo del vacio")).toEqual(["s02-1"]);
    expect(ids("gyf")).toHaveLength(3);
  });

  it("devuelve vacío si no hay coincidencias", () => {
    expect(ids("zzz")).toEqual([]);
  });

  it("no trata el texto como expresión regular", () => {
    expect(ids(".*")).toEqual([]);
    expect(normalize("(L)")).toBe("(l)");
  });
});
