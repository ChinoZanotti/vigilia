import type { PlaceRecord, VisitedInput } from "@vigilia/shared/api";
import { createQueue, type Unsaved } from "./queue.ts";

/**
 * Lo que se pide para un lugar. Es un texto y no un objeto porque al volver un pedido se compara con lo último.
 * `visited` conserva «nada pendiente» si otro dispositivo lo puso; `reopened` lo quita.
 */
export type Mark = "unvisited" | "visited" | "done" | "reopened";

export const bodyOf: Readonly<Record<Mark, VisitedInput>> = {
  unvisited: { visited: false },
  visited: { visited: true },
  done: { visited: true, done: true },
  reopened: { visited: true, done: false },
};

type Marks = Pick<PlaceRecord, "visited" | "done">;

/** Cómo queda un lugar al aplicar lo pedido. */
export function applyMark(before: Marks | undefined, mark: Mark): Marks {
  const { visited, done = before?.done ?? false } = bodyOf[mark];
  return { visited, done: visited && done };
}
export interface Target {
  campaignId: string;
  placeId: string;
}

/** Lo guardado ya es lo que se pidió. */
export function isSaved(saved: Marks | undefined, mark: Mark): boolean {
  const wanted = applyMark(saved, mark);
  return (saved?.visited ?? false) === wanted.visited && (saved?.done ?? false) === wanted.done;
}

interface SaverOptions {
  save: (target: Target, mark: Mark) => Promise<void>;
  canRetry: (error: unknown) => boolean;
  isUncertain: (error: unknown) => boolean;
  onFailed: (target: Target, mark: Mark, error: unknown, unsure: boolean) => void;
}

export interface Failed extends Target {
  mark: Mark;
}

const keyOf = ({ campaignId, placeId }: Target) => `${campaignId}/${placeId}`;
const flat = ({ target, value }: Unsaved<Target, Mark>): Failed => ({ campaignId: target.campaignId, placeId: target.placeId, mark: value });

/** La cola de las marcas: de a un pedido por lugar. */
export function createSaver(options: SaverOptions) {
  const queue = createQueue<Target, Mark>({ keyOf, ...options });
  // React compara lo que recibe: la misma lista tiene que ser el mismo objeto.
  let last = { from: queue.failed(), list: [] as readonly Failed[] };
  return {
    ...queue,
    forget: (saved: (failure: Failed) => boolean) => queue.forget((failure) => saved(flat(failure))),
    failed: () => {
      const from = queue.failed();
      if (from !== last.from) last = { from, list: from.map(flat) };
      return last.list;
    },
  };
}

/** Lo que se muestra de un lugar: lo pedido tiene prioridad sobre lo guardado. */
export const pendingFor = (pending: ReadonlyMap<string, { value: Mark }>, target: Target) => pending.get(keyOf(target))?.value;
