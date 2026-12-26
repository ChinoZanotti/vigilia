import { systems } from "@vigilia/shared";
import type { PlaceRecord } from "@vigilia/shared/api";
import { expect, it } from "vitest";
import { countVisited, filterCatalog, isDone, NO_FILTERS, type Filters } from "./filter.ts";

const record = (placeId: string, visited: boolean): [string, PlaceRecord] => [placeId, { placeId, visited, done: false, notes: "", notesVersion: 0 }];
const records = new Map([record("s03-1", true), record("s03-3", true), record("s03-2", false)]);
const ids = (filters: Partial<Filters>, known: typeof records | null = records) =>
  filterCatalog(systems, { ...NO_FILTERS, ...filters }, known).flatMap((system) => system.places.map((place) => place.id));

it("separa visitados y sin visitar; sin registro cuenta como sin visitar", () => {
  expect(ids({ status: "visited" })).toEqual(["s03-1", "s03-3"]);
  expect(ids({ status: "unvisited" })).toHaveLength(70);
  expect(ids({ status: "unvisited" })).toContain("s03-2");
});

it("combina aterrizaje con lo demás", () => {
  expect(ids({ landing: true })).toHaveLength(18);
  expect(ids({ landing: true, status: "visited" })).toEqual(["s03-3"]);
  expect(ids({ landing: true, status: "visited", text: "gyf" })).toEqual([]);
});

it("lo recién marcado sigue en Sin visitar hasta cambiar de filtro", () => {
  expect(ids({ status: "unvisited", kept: new Set(["s03-1"]) })).toHaveLength(71);
});

it("sin conocer el registro no oculta nada ni cuenta", () => {
  expect(ids({ status: "visited" }, null)).toHaveLength(72);
  const [, toi] = systems;
  if (!toi) throw new Error("Falta TOI-2");
  expect(countVisited(toi, null)).toBeNull();
  expect(countVisited(toi, records)).toBe(2);
});

it("«nada pendiente» exige visitado y no cambia los filtros ni el avance", () => {
  const known = new Map(records);
  known.set("s03-1", { placeId: "s03-1", visited: true, done: true, notes: "", notesVersion: 0 });
  known.set("s03-2", { placeId: "s03-2", visited: false, done: true, notes: "", notesVersion: 0 });
  expect(["s03-1", "s03-2", "s03-3", "s04-1"].map((id) => isDone(known, id))).toEqual([true, false, false, false]);
  expect(ids({ status: "visited" }, known)).toEqual(["s03-1", "s03-3"]);
});
