import type { Priority, Section } from "@vigilia/shared";

export const SECTION_NAMES: Record<Section, string> = {
  security: "Seguridad",
  recon: "Reconocimiento",
  science: "Ciencia",
  engineering: "Ingeniería",
};

export const PRIORITY_NAMES: Record<Priority, string> = { wanted: "La busco", useful: "Me sirve", unwanted: "No me interesa" };

export const chargesText = (charges: number) => (charges === 1 ? "1 carga" : `${charges} cargas`);

/** Tripulantes por Sección. Sin entrada es ninguno; null, todavía no se sabe. */
export type Counts = Partial<Record<Section, number>> | null;
