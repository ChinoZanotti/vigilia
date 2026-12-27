import type { Ability } from "./types.ts";

/** En el orden en que se muestran siempre. */
export const SECTIONS = ["security", "recon", "science", "engineering"] as const;
export type Section = (typeof SECTIONS)[number];

/** Lo que el jugador piensa de una Habilidad. Sin fila equivale a sin marcar. */
export const PRIORITIES = ["wanted", "useful", "unwanted"] as const;
export type Priority = (typeof PRIORITIES)[number];

// PROVISORIO: solo las cinco que muestra el reglamento. No se puede publicar así: falta transcribir las cartas.
// Solo nombre y Cargas iniciales, nunca el efecto. Un id publicado no cambia ni se reutiliza.
export const abilities: readonly Ability[] = [
  { id: "h01", name: "Abnegado", charges: 1 },
  { id: "h02", name: "Colaborador", charges: 2 },
  { id: "h03", name: "Competente", charges: 2 },
  { id: "h04", name: "Dinámique", charges: 3 },
  { id: "h05", name: "Multitalento", charges: 2 },
];
