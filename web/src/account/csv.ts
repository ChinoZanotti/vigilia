import { systems } from "@vigilia/shared";
import type { AccountExport } from "@vigilia/shared/api";
import { fullName } from "../registry/names.ts";

const HEADER = ["Campaña", "Creada", "Sistema", "Página", "Lugar", "Visitado", "Nada pendiente", "Nota"];
/** Una planilla tomaría el texto como fórmula: "- agua" daría error y "=…" se ejecutaría. */
const FORMULA = /^\s*[=+\-@＝＋－＠]/;

const cell = (value: string) => `"${(FORMULA.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
const yes = (value: boolean) => (value ? "sí" : "no");

/** Día del teléfono, en un formato que se ordena solo. */
export const day = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");

/** Una fila por lugar visitado o con nota. Con ";", que es lo que Excel espera en español. */
export function toCsv({ campaigns }: AccountExport): string {
  const rows = campaigns.flatMap(({ name, createdAt, records }) => {
    const campaign = [name, day(new Date(createdAt))];
    const left = new Map(records.map((record) => [record.placeId, record]));
    const row = (system: string, page: string, place: string, id: string) => {
      const record = left.get(id);
      left.delete(id);
      return record ? [[...campaign, system, page, place, yes(record.visited), yes(record.done), record.notes]] : [];
    };
    const known = systems.flatMap((system) =>
      system.places.flatMap((place) => row(system.name, String(system.page), fullName(place), place.id)),
    );
    // Un lugar más nuevo que esta versión de la app: mejor con su id que perdido.
    const unknown = [...left.keys()].flatMap((id) => row("", "", id, id));
    const all = [...known, ...unknown];
    return all.length > 0 ? all : [[...campaign, "", "", "", "", "", ""]];
  });
  // La marca del principio le dice a Excel que es UTF-8.
  return `\uFEFF${[HEADER, ...rows].map((row) => `${row.map(cell).join(";")}\r\n`).join("")}`;
}
