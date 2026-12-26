/** Lo que falta guardar de una nota. */
export interface Draft {
  text: string;
  /** Versión guardada sobre la que se escribió. */
  base: number;
  /** Textos enviados sin respuesta: si uno aparece guardado, es propio y no un conflicto. */
  tried: string[];
}

export interface DraftStorage {
  load: () => [key: string, draft: Draft][];
  read: (key: string) => Draft | null;
  /** Falso si no se pudo: el almacenamiento está bloqueado o lleno. */
  write: (key: string, draft: Draft) => boolean;
  /** Con `text`, solo borra si sigue siendo ese: otra pestaña pudo escribir algo más nuevo. */
  clear: (key: string, text?: string) => void;
  /** Avisa cuando otra pestaña cambia un borrador. */
  watch: (notify: (key: string) => void) => void;
}

// Sigue la campaña, que es de un solo usuario, y el lugar: así quedan separados también por cuenta.
const PREFIX = "vigilia:nota:";

function parse(value: string | null): Draft | null {
  try {
    const data = JSON.parse(value ?? "null") as Partial<Draft> | null;
    if (typeof data?.text !== "string" || !Number.isInteger(data.base)) return null;
    const base = data.base ?? 0;
    if (base < 0 || base > 2_147_483_647) return null;
    const tried = Array.isArray(data.tried) ? data.tried.filter((text) => typeof text === "string") : [];
    return { text: data.text, base, tried };
  } catch {
    return null;
  }
}

/** Borradores en este teléfono. Si el almacenamiento está bloqueado o lleno, quedan solo en memoria. */
export const phoneDrafts: DraftStorage = {
  load() {
    try {
      return Object.keys(localStorage)
        .filter((key) => key.startsWith(PREFIX))
        .flatMap((key): [string, Draft][] => {
          const draft = parse(localStorage.getItem(key));
          return draft ? [[key.slice(PREFIX.length), draft]] : [];
        });
    } catch {
      return [];
    }
  },
  read(key) {
    try {
      return parse(localStorage.getItem(PREFIX + key));
    } catch {
      return null;
    }
  },
  write(key, { text, base, tried }) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify({ text, base, tried }));
      return true;
    } catch {
      return false;
    }
  },
  clear(key, text) {
    try {
      if (text === undefined || parse(localStorage.getItem(PREFIX + key))?.text === text) localStorage.removeItem(PREFIX + key);
    } catch {
      // No había nada guardado.
    }
  },
  watch(notify) {
    window.addEventListener("storage", ({ key }) => {
      if (key?.startsWith(PREFIX)) notify(key.slice(PREFIX.length));
    });
  },
};
