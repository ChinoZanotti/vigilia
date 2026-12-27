import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AbilityOption } from "./AbilityOption.tsx";
import { AbilityRow } from "./AbilityRow.tsx";
import { CrewSection } from "./CrewSection.tsx";
import { RecruitCard } from "./RecruitCard.tsx";
import { SectionCounts } from "./SectionCounts.tsx";
import { SectionPicker } from "./SectionPicker.tsx";
import { SegmentedControl } from "./SegmentedControl.tsx";

const nothing = () => undefined;
const html = renderToStaticMarkup;
const text = (markup: string) => markup.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const pressed = (markup: string) => [...markup.matchAll(/aria-pressed="(\w+)"/g)].map(([, value]) => value);

it("cuenta siempre las cuatro Secciones, en el mismo orden", () => {
  expect(text(html(h(SectionCounts, { label: "x", counts: { engineering: 2, security: 1 } })))).toBe(
    "|Seguridad|1|Reconocimiento|0|Ciencia|0|Ingeniería|2|",
  );
});

it("sin el dato no muestra ceros ni «sin tripulantes»", () => {
  const counts = text(html(h(SectionCounts, { label: "x", counts: null })));
  expect(counts).not.toContain("0");
  expect(counts.match(/—/g)).toHaveLength(4);
  expect(text(html(h(CrewSection, { section: "recon", count: null })))).toBe("|Reconocimiento|—|Sin datos|");
  expect(text(html(h(AbilityRow, { name: "Una", charges: 1, total: null, priority: null, onChange: nothing })))).toContain("En tu tripulación: |—|Sin datos|");
});

it("dice cuántos hay en la Sección", () => {
  const section = (count: number) => text(html(h(CrewSection, { section: "science", count })));
  expect(section(0)).toContain("Sin tripulantes");
  expect(section(1)).toContain("|1 tripulante|");
  expect(section(2)).toContain("|2 tripulantes|");
});

it("distingue la prioridad sin cargar de la que no se marcó", () => {
  const card = (priority: "wanted" | null | undefined) => text(html(h(RecruitCard, { name: "Una", charges: 2, priority, counts: {}, onAdd: nothing })));
  expect(card(null)).toContain("Prioridad sin cargar");
  expect(card(undefined)).toContain("Sin prioridad");
  expect(card("wanted")).toContain("La busco");
});

it("sin cargar la prioridad no se puede tocar", () => {
  const row = (priority: "useful" | null | undefined) => html(h(AbilityRow, { name: "Una", charges: 1, total: 0, priority, onChange: nothing }));
  expect(row(null).match(/disabled/g)).toHaveLength(3);
  expect(row(undefined)).not.toContain("disabled");
  expect(pressed(row("useful"))).toEqual(["false", "true", "false"]);
  expect(text(row("useful"))).toContain("1 Carga inicial · No está en tu tripulación");
});

it("la Sección empieza sin elegir", () => {
  expect(pressed(html(h(SectionPicker, { value: undefined, onChange: nothing })))).toEqual(["false", "false", "false", "false"]);
  expect(pressed(html(h(SectionPicker, { value: "recon", onChange: nothing })))).toEqual(["false", "true", "false", "false"]);
});

it("una Habilidad suelta no dice si está marcada", () => {
  expect(pressed(html(h(AbilityOption, { name: "Una", onToggle: nothing })))).toEqual([]);
  expect(pressed(html(h(AbilityOption, { name: "Una", selected: false, onToggle: nothing })))).toEqual(["false"]);
});

/** Botones que arma el componente, para tocarlos sin navegador. */
const tap = (element: ReturnType<typeof SegmentedControl>, index: number) => {
  const { children } = element.props as { children: { props: { onClick: () => void } }[] };
  children[index]?.props.onClick();
};

it("tocar la opción elegida la quita solo si se puede", () => {
  const options = [
    { id: 1, label: "1" },
    { id: 2, label: "2" },
  ];
  const got: (number | undefined)[] = [];
  const onChange = (id: number | undefined) => got.push(id);
  const clearable = SegmentedControl({ label: "x", options, value: 1, clearable: true, onChange });
  tap(clearable, 0);
  tap(clearable, 1);
  tap(SegmentedControl({ label: "x", options, value: 1, onChange }), 0);
  expect(got).toEqual([undefined, 2, 1]);
});
