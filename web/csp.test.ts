import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { csp } from "./csp.ts";

it("Render publica la misma política que usan las pruebas", () => {
  expect(readFileSync(new URL("../render.yaml", import.meta.url), "utf8")).toContain(`value: "${csp}"`);
});
