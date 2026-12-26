// Genera src/styles/tokens.css desde design/tokens.json, copia del sistema de diseño.
// Uso: npm run tokens
import { readFileSync, writeFileSync } from "node:fs";

interface Token {
  name: string;
  value: string | Record<string, string>;
}
interface Family {
  tokens: Token[];
}
interface Design {
  color: Family & { themes: { id: string }[] };
  type: {
    families: Record<string, string>;
    groups: {
      family: string;
      styles: { name: string; fontSize: string; lineHeight: string; fontWeight: number }[];
    }[];
  };
  [family: string]: unknown;
}

const source = new URL("../design/tokens.json", import.meta.url);
const target = new URL("../src/styles/tokens.css", import.meta.url);

export function buildCss(): string {
  const design = JSON.parse(readFileSync(source, "utf8")) as Design;
  const plain = ["spacing", "radius", "size", "stroke", "duration", "shadow"]
    .flatMap((family) => (design[family] as Family).tokens)
    .map(({ name, value }) => `  --${name}: ${typeof value === "string" ? value : Object.values(value)[0]};`);
  const families = Object.entries(design.type.families).map(([key, stack]) => `  --font-${key}: ${stack};`);
  const text = design.type.groups.flatMap(({ family, styles }) =>
    styles.map((s) => `  --text-${s.name}: ${s.fontWeight} ${s.fontSize}/${s.lineHeight} var(--font-${family});`),
  );
  const themes = design.color.themes.map(({ id }, index) => {
    const colors = design.color.tokens.map(({ name, value }) => {
      const color = typeof value === "string" ? value : value[id];
      if (!color) throw new Error(`Falta ${name} en el tema ${id}`);
      return `  --${name}: ${color};`;
    });
    const selector = index === 0 ? `:root,\n[data-theme="${id}"]` : `[data-theme="${id}"]`;
    return [`${selector} {`, `  color-scheme: ${id};`, ...colors, "}"].join("\n");
  });
  return [
    "/* Generado por scripts/tokens.ts desde design/tokens.json. No editar a mano. */",
    ["\n:root {", ...plain, ...families, ...text, "}"].join("\n"),
    ...themes.map((theme) => `\n${theme}`),
    "",
  ].join("\n");
}

if (import.meta.main) writeFileSync(target, buildCss());
