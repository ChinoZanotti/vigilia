import { abilities } from "@vigilia/shared";
import type { AccountExport } from "@vigilia/shared/api";
import { expect, it } from "vitest";
import { toCsv } from "./csv.ts";

const createdAt = "2026-12-26T15:00:00.000Z";
type Records = AccountExport["campaigns"][number]["records"];
const lines = (records: Records, name = "Los martes") => toCsv({ campaigns: [{ name, createdAt, records }] }).split("\r\n").slice(1, -1);
const record = (placeId: string, notes = "", done = false) => ({ placeId, visited: true, done, notes });

it("escribe una fila por lugar, en el orden del mapa y con sus datos", () => {
  const csv = toCsv({ campaigns: [{ name: "Los martes", createdAt, records: [record("s03-3", "Volver con Ana", true), record("s03-2")] }] });
  expect(csv).toBe(
    [
      '\uFEFF"Campaña";"Creada";"Sistema";"Página";"Lugar";"Visitado";"Nada pendiente";"Nota"',
      '"Los martes";"2026-12-26";"TOI-2";"3";"TOI-2 B";"sí";"no";""',
      '"Los martes";"2026-12-26";"TOI-2";"3";"TOI-2 C «Pelúcido»";"sí";"sí";"Volver con Ana"',
      "",
    ].join("\r\n"),
  );
});

it("una campaña sin nada también figura", () => {
  expect(lines([])).toEqual(['"Los martes";"2026-12-26";"";"";"";"";"";""']);
});

it("comillas, punto y coma y renglones quedan dentro de la nota", () => {
  expect(lines([record("s03-3", 'Dijo "hola"; y\nse fue')])[0]).toMatch(/;"Dijo ""hola""; y\nse fue"$/);
});

it.each(["=1+1", "- agua", "+1", "@SUM(A1)", " =1", "\t=1", "＝1"])("la planilla no toma %j como fórmula", (text) => {
  expect(lines([record("s03-3", text)], text)[0]).toMatch(new RegExp(`^"'.*;"'`));
});

it("no pierde un lugar que esta versión todavía no conoce", () => {
  expect(lines([record("s99-1", "Nueva")])).toEqual(['"Los martes";"2026-12-26";"";"";"s99-1";"sí";"no";"Nueva"']);
});

it("agrega la tripulación y las prioridades en tablas aparte", () => {
  const csv = toCsv({
    campaigns: [{ name: "Los martes", createdAt, records: [], crew: [{ abilityId: "h01", section: "science", rank: 2 }, { abilityId: "h99", section: "recon", rank: 1 }] }],
    priorities: [{ abilityId: "h99", priority: "useful" }, { abilityId: "h01", priority: "wanted" }],
  });
  const [first] = abilities;
  expect(csv.split("\r\n").slice(2)).toEqual([
    "",
    '"Campaña";"Creada";"Habilidad";"Sección";"Escalafón"',
    `"Los martes";"2026-12-26";"${first?.name ?? ""}";"Ciencia";"2"`,
    '"Los martes";"2026-12-26";"h99";"Reconocimiento";"1"',
    "",
    '"Habilidad";"Prioridad"',
    `"${first?.name ?? ""}";"La busco"`,
    '"h99";"Me sirve"',
    "",
  ]);
});

it("sin tripulación ni prioridades no agrega tablas vacías", () => {
  expect(toCsv({ campaigns: [{ name: "Los martes", createdAt, records: [], crew: [] }], priorities: [] })).not.toContain("Habilidad");
});
