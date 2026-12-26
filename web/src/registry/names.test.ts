import { expect, it } from "vitest";
import { placeName, sameName } from "./names.ts";

it("confirma sin mirar mayúsculas ni espacios de más", () => {
  expect(sameName("  los  MARTES ", "Los martes")).toBe(true);
  expect(sameName("Campan\u0303a 1", "Campaña 1")).toBe(true);
});

it("los acentos y el resto del texto sí cuentan", () => {
  expect(sameName("Expedicion", "Expedición")).toBe(false);
  expect(sameName("Los marte", "Los martes")).toBe(false);
  expect(sameName("", "Los martes")).toBe(false);
});

it("nombra el lugar completo", () => {
  expect(placeName("s03-3")).toBe("TOI-2 C «Pelúcido»");
  expect(placeName("s03-2")).toBe("TOI-2 B");
});
