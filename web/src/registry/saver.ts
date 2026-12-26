export interface Target {
  campaignId: string;
  placeId: string;
}

interface SaverOptions {
  save: (target: Target, visited: boolean) => Promise<void>;
  /** Falso si insistir no sirve, como cuando la campaña ya no existe. */
  canRetry: (error: unknown) => boolean;
  /** No se pudo guardar lo último que se pidió: la marca ya volvió atrás. */
  onFailed: (target: Target, visited: boolean, error: unknown) => void;
}

export interface Failed extends Target {
  visited: boolean;
}

const keyOf = ({ campaignId, placeId }: Target) => `${campaignId}/${placeId}`;

/**
 * Guarda las marcas de a una por lugar. Si se toca varias veces mientras viaja un pedido, al volver se manda
 * solo lo último: así los cambios no se cruzan en el camino.
 */
export function createSaver({ save, canRetry, onFailed }: SaverOptions) {
  const wanted = new Map<string, boolean>();
  const failed = new Map<string, Failed>();
  const listeners = new Set<() => void>();
  let snapshot: ReadonlyMap<string, boolean> = new Map();
  let failures: readonly Failed[] = [];
  const publish = () => {
    snapshot = new Map(wanted);
    failures = [...failed.values()];
    listeners.forEach((notify) => notify());
  };

  async function run(target: Target): Promise<void> {
    const key = keyOf(target);
    for (;;) {
      const sent = wanted.get(key) ?? false;
      let failure: { error: unknown } | null = null;
      try {
        await save(target, sent);
      } catch (error) {
        failure = { error };
      }
      // Cambió mientras viajaba. Aunque haya fallado, se manda lo nuevo: pudo haberse guardado igual.
      if (wanted.get(key) !== sent) continue;
      wanted.delete(key);
      if (failure && canRetry(failure.error)) failed.set(key, { ...target, visited: sent });
      publish();
      if (failure) onFailed(target, sent, failure.error);
      return;
    }
  }

  function set({ campaignId, placeId }: Target, visited: boolean): void {
    const target = { campaignId, placeId };
    const key = keyOf(target);
    const busy = wanted.has(key);
    wanted.set(key, visited);
    failed.delete(key);
    publish();
    if (!busy) void run(target);
  }

  return {
    set,
    /** Vuelve a mandar todo lo que falló y sigue sin resolverse. */
    retry: () => [...failed.values()].forEach((failure) => set(failure, failure.visited)),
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
export const pendingFor = (pending: ReadonlyMap<string, boolean>, target: Target) => pending.get(keyOf(target));
