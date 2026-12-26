import type { PlaceRecord, VisitedInput } from "@vigilia/shared/api";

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
  /** Falso si insistir no sirve, como cuando la campaña ya no existe. */
  canRetry: (error: unknown) => boolean;
  /** Verdadero si no se sabe si llegó a guardarse. */
  isUncertain: (error: unknown) => boolean;
  /**
   * No se pudo guardar lo último que se pidió: la marca ya volvió atrás. `unsure`: este pedido o uno anterior
   * pudo haberse guardado igual, y lo que se muestra puede no ser lo que hay en el servidor.
   */
  onFailed: (target: Target, mark: Mark, error: unknown, unsure: boolean) => void;
}

export interface Failed extends Target {
  mark: Mark;
}

const keyOf = ({ campaignId, placeId }: Target) => `${campaignId}/${placeId}`;

/**
 * Guarda las marcas de a una por lugar. Si se toca varias veces mientras viaja un pedido, al volver se manda
 * solo lo último: así los cambios no se cruzan en el camino.
 */
export function createSaver({ save, canRetry, isUncertain, onFailed }: SaverOptions) {
  const wanted = new Map<string, Mark>();
  const failed = new Map<string, Failed>();
  const listeners = new Set<() => void>();
  let snapshot: ReadonlyMap<string, Mark> = new Map();
  let failures: readonly Failed[] = [];
  const publish = () => {
    snapshot = new Map(wanted);
    failures = [...failed.values()];
    listeners.forEach((notify) => notify());
  };

  async function run(target: Target): Promise<void> {
    const key = keyOf(target);
    let unsure = false;
    for (;;) {
      const sent = wanted.get(key);
      if (!sent) return;
      let failure: { error: unknown } | null = null;
      try {
        await save(target, sent);
      } catch (error) {
        failure = { error };
      }
      unsure = failure !== null && (unsure || isUncertain(failure.error));
      // Cambió mientras viajaba. Aunque haya fallado, se manda lo nuevo: pudo haberse guardado igual.
      if (wanted.get(key) !== sent) continue;
      wanted.delete(key);
      if (failure && canRetry(failure.error)) failed.set(key, { ...target, mark: sent });
      publish();
      if (failure) onFailed(target, sent, failure.error, unsure);
      return;
    }
  }

  function set({ campaignId, placeId }: Target, mark: Mark): void {
    const target = { campaignId, placeId };
    const key = keyOf(target);
    const busy = wanted.has(key);
    wanted.set(key, mark);
    failed.delete(key);
    publish();
    if (!busy) void run(target);
  }

  return {
    set,
    /** Vuelve a mandar todo lo que falló y sigue sin resolverse. */
    retry: () => [...failed.values()].forEach((failure) => set(failure, failure.mark)),
    /** Al releer: lo que figuraba como fallido y sí se guardó no se vuelve a mandar. */
    forget(saved: (failure: Failed) => boolean): void {
      const settled = [...failed].filter(([, failure]) => saved(failure));
      if (settled.length === 0) return;
      settled.forEach(([key]) => failed.delete(key));
      publish();
    },
    /** Lo que no se pudo guardar. Cada lugar sale de acá al volver a tocarlo. */
    failed: () => failures,
    /** Lo pedido y todavía sin confirmar. */
    pending: () => snapshot,
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
  };
}

/** Lo que se muestra de un lugar: lo pedido tiene prioridad sobre lo guardado. */
export const pendingFor = (pending: ReadonlyMap<string, Mark>, target: Target) => pending.get(keyOf(target));
