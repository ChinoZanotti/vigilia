import { abilities, type Priority, type Section } from "@vigilia/shared";

export const SECTION_NAMES: Record<Section, string> = {
  security: "Seguridad",
  recon: "Reconocimiento",
  science: "Ciencia",
  engineering: "Ingeniería",
};

export const PRIORITY_NAMES: Record<Priority, string> = { wanted: "La busco", useful: "Me sirve", unwanted: "No me interesa" };

/** Es el número de la carta, que no es un máximo. */
export const chargesText = (charges: number) => (charges === 1 ? "1 Carga inicial" : `${charges} Cargas iniciales`);

/** Una Habilidad más nueva que esta versión de la app se muestra con su id. */
export const abilityName = (id: string) => abilities.find((ability) => ability.id === id)?.name ?? id;

/** Tripulantes por Sección. Sin entrada es ninguno; null, todavía no se sabe. */
export type Counts = Partial<Record<Section, number>> | null;
