import { systems } from "@vigilia/shared";
import type { PlaceRecord } from "@vigilia/shared/api";
import { expect, it } from "vitest";
import { countVisited, filterCatalog, NO_FILTERS, type Filters } from "./filter.ts";

const record = (placeId: string, visited: boolean): [string, PlaceRecord] => [placeId, { placeId, visited, notes: "", notesVersion: 0 }];
const records = new Map([record("s03-1", true), record("s03-3", true), record("s03-2", false)]);
const ids = (filters: Partial<Filters>, known: typeof records | null = records) =>
  filterCatalog(systems, { ...NO_FILTERS, ...filters }, known).flatMap((system) => system.places.map((place) => place.id));

it("separa visitados y pendientes; sin registro cuenta como pendiente", () => {
  expect(ids({ status: "visited" })).toEqual(["s03-1", "s03-3"]);
  expect(ids({ status: "pending" })).toHaveLength(70);
  expect(ids({ status: "pending" })).toContain("s03-2");
});

it("combina aterrizaje con lo demás", () => {
  expect(ids({ landing: true })).toHaveLength(18);
  expect(ids({ landing: true, status: "visited" })).toEqual(["s03-3"]);
  expect(ids({ landing: true, status: "visited", text: "gyf" })).toEqual([]);
});

it("lo recién marcado sigue en Pendientes hasta cambiar de filtro", () => {
  expect(ids({ status: "pending", kept: new Set(["s03-1"]) })).toHaveLength(71);
});

it("sin conocer el registro no oculta nada ni cuenta", () => {
  expect(ids({ status: "visited" }, null)).toHaveLength(72);
  const [, toi] = systems;
  if (!toi) throw new Error("Falta TOI-2");
  expect(countVisited(toi, null)).toBeNull();
  expect(countVisited(toi, records)).toBe(2);
});
