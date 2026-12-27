import type { CrewChange, CrewMember } from "@vigilia/shared/api";
import type { Counts } from "./text.ts";

/** Lo que se pide para un tripulante. `member` es cómo queda, o cómo estaba si se lo quita. */
export type Wish =
  | { how: "add" | "remove"; member: CrewMember }
  /** Solo lo que cambió, para no pisar lo que se haya cambiado en otro dispositivo. */
  | { how: "change"; member: CrewMember; change: CrewChange };

/** Zod deja escribir la clave con undefined: acá, sin valor es que no cambió. */
const applyChange = (member: CrewMember, { section, rank }: CrewChange): CrewMember => ({
  ...member,
  section: section ?? member.section,
  rank: rank ?? member.rank,
});

/** Suma un pedido al que todavía no se confirmó, para que ninguno de los dos se pierda. */
export function mergeWish(before: Wish | undefined, next: Wish): Wish {
  if (next.how !== "change" || !before) return next;
  // Todavía no existe en el servidor: sigue siendo un alta.
  if (before.how === "add") return { how: "add", member: next.member };
  return before.how === "change" ? { ...next, change: { ...before.change, ...next.change } } : next;
}

/** Cómo queda la lista con lo pedido. Un cambio sobre alguien que ya no está no lo trae de vuelta. */
export function applyWish(crew: readonly CrewMember[], wish: Wish): CrewMember[] {
  const { member } = wish;
  if (wish.how === "remove") return crew.filter(({ id }) => id !== member.id);
  if (wish.how === "change") return crew.map((old) => (old.id === member.id ? applyChange(old, wish.change) : old));
  return crew.some(({ id }) => id === member.id) ? crew.map((old) => (old.id === member.id ? member : old)) : [...crew, member];
}

/** Lo guardado ya es lo que se pidió. */
export function isGranted(crew: readonly CrewMember[], wish: Wish): boolean {
  const saved = crew.find(({ id }) => id === wish.member.id);
  if (!saved || wish.how === "remove") return !saved && wish.how === "remove";
  return changeBetween(saved, wish.how === "change" ? applyChange(saved, wish.change) : wish.member) === null;
}

/** Qué cambió entre dos versiones. null si nada. */
export function changeBetween(before: CrewMember, after: Pick<CrewMember, "section" | "rank">): CrewChange | null {
  if (before.section === after.section && before.rank === after.rank) return null;
  return { ...(before.section !== after.section && { section: after.section }), ...(before.rank !== after.rank && { rank: after.rank }) };
}

/** Tripulantes con una Habilidad, por Sección. */
export function countBySection(crew: readonly CrewMember[] | null, abilityId: string): Counts {
  if (!crew) return null;
  const counts: NonNullable<Counts> = {};
  for (const member of crew) if (member.abilityId === abilityId) counts[member.section] = (counts[member.section] ?? 0) + 1;
  return counts;
}
