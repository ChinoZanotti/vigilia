import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildCss } from "./tokens.ts";

it("tokens.css está al día con tokens.json", () => {
  const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
  expect(css.replaceAll("\r\n", "\n")).toBe(buildCss());
});
