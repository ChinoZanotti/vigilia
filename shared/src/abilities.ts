import type { Ability } from "./types.ts";

/** En el orden en que se muestran siempre. */
export const SECTIONS = ["security", "recon", "science", "engineering"] as const;
export type Section = (typeof SECTIONS)[number];

/** Lo que el jugador piensa de una Habilidad. Sin fila equivale a sin marcar. */
export const PRIORITIES = ["wanted", "useful", "unwanted"] as const;
export type Priority = (typeof PRIORITIES)[number];

// Tomadas de las cartas. Solo nombre y Cargas iniciales, nunca el efecto.
// La carta concuerda con el personaje («Abnegado», «Abnegada»): es una sola Habilidad y acá van las dos formas.
// Un id publicado no cambia ni se reutiliza. Una nueva lleva el id siguiente y va en su lugar alfabético.
export const abilities: readonly Ability[] = [
  { id: "h01", name: "Abnegado/a", charges: 1 },
  { id: "h02", name: "Alerta", charges: 3 },
  { id: "h03", name: "Alfa", charges: 3 },
  { id: "h04", name: "Archivista", charges: 2 },
  { id: "h05", name: "Baza ganadora", charges: 1 },
  { id: "h06", name: "Bien entrenado/a", charges: 3 },
  { id: "h07", name: "Buscador/a", charges: 2 },
  { id: "h08", name: "Cargador/a", charges: 2 },
  { id: "h09", name: "Colaborador/a", charges: 2 },
  { id: "h10", name: "Competente", charges: 2 },
  { id: "h11", name: "Consejero/a", charges: 3 },
  { id: "h12", name: "Cuidadoso/a", charges: 4 },
  { id: "h13", name: "Dinámico/a", charges: 3 },
  { id: "h14", name: "Disciplinado/a", charges: 2 },
  { id: "h15", name: "Eficiente", charges: 2 },
  { id: "h16", name: "Ermitaño/a", charges: 1 },
  { id: "h17", name: "Flexible", charges: 2 },
  { id: "h18", name: "Fortaleza", charges: 2 },
  { id: "h19", name: "Fuerza bruta", charges: 2 },
  { id: "h20", name: "Inquebrantable", charges: 2 },
  { id: "h21", name: "Inspiración", charges: 2 },
  { id: "h22", name: "Metódico/a", charges: 1 },
  { id: "h23", name: "Multitalento", charges: 2 },
  { id: "h24", name: "Narrador/a", charges: 2 },
  { id: "h25", name: "Previsión", charges: 3 },
  { id: "h26", name: "Protector/a", charges: 1 },
  { id: "h27", name: "Redaños", charges: 2 },
  { id: "h28", name: "Reservas ocultas", charges: 1 },
  { id: "h29", name: "Resistencia", charges: 3 },
  { id: "h30", name: "Seguidor/a", charges: 3 },
  { id: "h31", name: "Sistemático/a", charges: 1 },
  { id: "h32", name: "Soldado", charges: 2 },
  { id: "h33", name: "Temerario/a", charges: 3 },
];
