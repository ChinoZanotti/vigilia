import type { CrewMember } from "@vigilia/shared/api";
import { expect, it } from "vitest";
import { applyWish, changeBetween, countBySection, isGranted, mergeWish, type Wish } from "./members.ts";

const ana: CrewMember = { id: "a", abilityId: "h01", section: "science", rank: 1 };
const bea: CrewMember = { id: "b", abilityId: "h01", section: "recon", rank: 2 };
const add: Wish = { how: "add", member: ana };
const remove: Wish = { how: "remove", member: ana };
const promote: Wish = { how: "change", member: { ...ana, rank: 2 }, change: { rank: 2 } };
const move: Wish = { how: "change", member: { ...ana, section: "recon", rank: 2 }, change: { section: "recon" } };

it("cambiar un alta sin confirmar sigue siendo un alta, con lo último", () => {
  expect(mergeWish(add, promote)).toEqual({ how: "add", member: { ...ana, rank: 2 } });
});

it("dos cambios seguidos se juntan", () => {
  expect(mergeWish(promote, move)).toMatchObject({ how: "change", change: { rank: 2, section: "recon" } });
});

it("quitar y volver a agregar mandan lo último", () => {
  expect(mergeWish(promote, remove)).toBe(remove);
  expect(mergeWish(remove, add)).toBe(add);
  expect(mergeWish(undefined, promote)).toBe(promote);
});

it("aplica lo pedido sin tocar a los demás", () => {
  expect(applyWish([bea], add)).toEqual([bea, ana]);
  expect(applyWish([ana, bea], add)).toEqual([ana, bea]);
  expect(applyWish([ana, bea], remove)).toEqual([bea]);
  expect(applyWish([{ ...ana, section: "engineering" }, bea], promote)).toEqual([{ ...ana, section: "engineering", rank: 2 }, bea]);
});

it("un cambio no trae de vuelta a quien ya no está", () => {
  expect(applyWish([bea], promote)).toEqual([bea]);
});

it("reconoce si lo guardado es lo pedido", () => {
  expect(isGranted([ana], add)).toBe(true);
  expect(isGranted([{ ...ana, rank: 3 }], add)).toBe(false);
  expect(isGranted([], add)).toBe(false);
  expect(isGranted([], remove)).toBe(true);
  expect(isGranted([ana], remove)).toBe(false);
  expect(isGranted([{ ...ana, section: "engineering", rank: 2 }], promote)).toBe(true);
  expect(isGranted([ana], promote)).toBe(false);
  expect(isGranted([], promote)).toBe(false);
});

it("manda solo lo que cambió", () => {
  expect(changeBetween(ana, ana)).toBeNull();
  expect(changeBetween(ana, { section: "science", rank: 3 })).toEqual({ rank: 3 });
  expect(changeBetween(ana, bea)).toEqual({ section: "recon", rank: 2 });
});

it("cuenta por Sección, y sin datos no inventa ceros", () => {
  expect(countBySection([ana, bea, { ...ana, id: "c" }, { ...ana, id: "d", abilityId: "h02" }], "h01")).toEqual({ science: 2, recon: 1 });
  expect(countBySection(null, "h01")).toBeNull();
});
