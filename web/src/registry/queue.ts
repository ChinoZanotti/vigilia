interface QueueOptions<Target, Value> {
  /** Lo que comparte clave se guarda de a un pedido. */
  keyOf: (target: Target) => string;
  save: (target: Target, value: Value) => Promise<void>;
  /** Falso si insistir no sirve, como cuando la campaña ya no existe. */
  canRetry: (error: unknown) => boolean;
  /** Verdadero si no se sabe si llegó a guardarse. */
  isUncertain: (error: unknown) => boolean;
  /**
   * No se pudo guardar lo último que se pidió: ya volvió atrás. `unsure`: este pedido o uno anterior
   * pudo haberse guardado igual, y lo que se muestra puede no ser lo que hay en el servidor.
   */
  onFailed: (target: Target, value: Value, error: unknown, unsure: boolean) => void;
}

export interface Unsaved<Target, Value> {
  target: Target;
  value: Value;
}

/**
 * Guarda de a un pedido por clave. Si algo cambia varias veces mientras viaja un pedido, al volver se manda
 * solo lo último: así los cambios no se cruzan en el camino.
 */
export function createQueue<Target, Value>({ keyOf, save, canRetry, isUncertain, onFailed }: QueueOptions<Target, Value>) {
  type Item = Unsaved<Target, Value>;
  const wanted = new Map<string, Item>();
  const failed = new Map<string, Item>();
  const listeners = new Set<() => void>();
  let snapshot: ReadonlyMap<string, Item> = new Map();
  let failures: readonly Item[] = [];
  const publish = () => {
    snapshot = new Map(wanted);
    failures = [...failed.values()];
    listeners.forEach((notify) => notify());
  };

  async function run(key: string): Promise<void> {
    let unsure = false;
    for (;;) {
      const sent = wanted.get(key);
      if (!sent) return;
      let failure: { error: unknown } | null = null;
      try {
        await save(sent.target, sent.value);
      } catch (error) {
        failure = { error };
      }
      unsure = failure !== null && (unsure || isUncertain(failure.error));
      // Cambió mientras viajaba. Aunque haya fallado, se manda lo nuevo: pudo haberse guardado igual.
      if (wanted.get(key)?.value !== sent.value) continue;
      wanted.delete(key);
      if (failure && canRetry(failure.error)) failed.set(key, sent);
      publish();
      if (failure) onFailed(sent.target, sent.value, failure.error, unsure);
      return;
    }
  }

  function set(target: Target, value: Value): void {
    const key = keyOf(target);
    const busy = wanted.has(key);
    wanted.set(key, { target, value });
    failed.delete(key);
    publish();
    if (!busy) void run(key);
  }

  return {
    set,
    /** Vuelve a mandar todo lo que falló y sigue sin resolverse. */
    retry: () => [...failed.values()].forEach(({ target, value }) => set(target, value)),
    /** Al releer: lo que figuraba como fallido y sí se guardó no se vuelve a mandar. */
    forget(saved: (failure: Item) => boolean): void {
      const settled = [...failed].filter(([, failure]) => saved(failure));
      if (settled.length === 0) return;
      settled.forEach(([key]) => failed.delete(key));
      publish();
    },
    /** Lo que no se pudo guardar. Sale de acá al volver a pedirlo. */
    failed: () => failures,
    /** Lo pedido y todavía sin confirmar. */
    pending: () => snapshot,
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
  };
}
