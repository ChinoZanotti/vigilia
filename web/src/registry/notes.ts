import type { PlaceRecord } from "@vigilia/shared/api";
import type { Draft, DraftStorage } from "./drafts.ts";
import type { Target } from "./saver.ts";

type Saved = Pick<PlaceRecord, "notes" | "notesVersion">;

export interface NoteEntry extends Target, Draft {
  /** "over": pasa del máximo y no se envía hasta acortarla. */
  phase: "waiting" | "saving" | "failed" | "conflict" | "over";
  message?: string | undefined;
  /** Insistir no alcanza: hay que acortarla. */
  full?: boolean | undefined;
  /** Está también en el teléfono, no solo en memoria. */
  stored: boolean;
  /** Lo guardado por otro dispositivo, mientras no se elija con cuál seguir. */
  theirs?: Saved | undefined;
}

export type Resolution = "mine" | "theirs" | "merge";

interface NotesOptions {
  /** Devuelve la versión nueva. */
  save: (target: Target, note: Saved) => Promise<number>;
  /** Si la falla es porque la nota cambió en otro lado, lo que hay guardado. */
  conflictOf: (error: unknown) => Saved | null;
  explain: (error: unknown) => { message: string; full: boolean };
  /** Otra pestaña terminó con ese borrador: lo que se sabía guardado puede estar viejo. */
  onSettledElsewhere: (target: Target) => void;
  storage: DraftStorage;
  isOnline: () => boolean;
  max: number;
  /** Pausa al escribir antes de guardar, en milisegundos. */
  delay?: number;
}

const keyOf = ({ campaignId, placeId }: Target) => `${campaignId}/${placeId}`;

/**
 * Notas que se guardan solas. Cada cambio queda primero en el teléfono y sale de ahí recién cuando el servidor
 * lo confirma. Viaja un pedido por nota; lo escrito mientras tanto se manda después.
 */
export function createNotes({ save, conflictOf, explain, onSettledElsewhere, storage, isOnline, max, delay = 1_500 }: NotesOptions) {
  const entries = new Map<string, NoteEntry>();
  const confirmed = new Set<string>();
  const running = new Set<string>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const listeners = new Set<() => void>();
  let stopped = false;

  for (const [key, draft] of storage.load()) {
    const [campaignId, placeId] = key.split("/");
    if (campaignId && placeId) entries.set(key, { campaignId, placeId, ...draft, stored: true, phase: draft.text.length > max ? "over" : "waiting" });
  }
  const view = () => ({ entries: new Map(entries) as ReadonlyMap<string, NoteEntry>, confirmed: new Set(confirmed) as ReadonlySet<string> });
  let snapshot = view();
  const publish = () => {
    snapshot = view();
    listeners.forEach((notify) => notify());
  };

  const phaseOf = (entry: Pick<NoteEntry, "text" | "theirs">) =>
    entry.text.length > max ? "over" : entry.theirs ? "conflict" : "waiting";

  function put(key: string, entry: Omit<NoteEntry, "stored">): void {
    entries.set(key, { ...entry, stored: storage.write(key, entry) });
    publish();
  }

  /** Otra pestaña pudo seguir escribiendo o terminar con el borrador: manda lo que hay en el teléfono. */
  function catchUp(key: string): void {
    const entry = entries.get(key);
    const draft = storage.read(key);
    if (draft && (draft.text !== entry?.text || draft.base !== entry.base)) {
      const [campaignId = "", placeId = ""] = key.split("/");
      entries.set(key, { campaignId, placeId, ...draft, stored: true, phase: phaseOf(draft) });
      publish();
    } else if (!draft && entry?.stored) {
      clearTimeout(timers.get(key));
      entries.delete(key);
      publish();
      onSettledElsewhere(entry);
    }
  }
  storage.watch((key) => {
    // Con un pedido en curso se mira al terminar.
    if (!stopped && !running.has(key)) catchUp(key);
  });

  function drop(key: string): void {
    const text = entries.get(key)?.text;
    clearTimeout(timers.get(key));
    entries.delete(key);
    if (text !== undefined) storage.clear(key, text);
    publish();
  }

  function schedule(key: string): void {
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => flush(key), delay));
  }

  function flush(key: string): void {
    clearTimeout(timers.get(key));
    if (stopped || running.has(key) || !entries.has(key)) return;
    catchUp(key);
    const entry = entries.get(key);
    if (!entry || !isOnline()) return;
    if (entry.phase === "waiting" || entry.phase === "failed") void run(key, entry);
  }

  async function run(key: string, entry: NoteEntry): Promise<void> {
    running.add(key);
    const sent = entry.text;
    put(key, { ...entry, phase: "saving", message: undefined, full: undefined, tried: [...entry.tried.filter((text) => text !== sent), sent].slice(-3) });
    let version: number | null = null;
    let failure: { error: unknown } | null = null;
    try {
      version = await save(entry, { notes: sent, notesVersion: entry.base });
    } catch (error) {
      failure = { error };
    }
    running.delete(key);
    if (stopped) return;
    const known = entries.get(key)?.text;
    catchUp(key);
    const now = entries.get(key);
    // Se descartó mientras viajaba.
    if (!now) return;
    // Otra pestaña lo cambió: lo que falta es de ella.
    if (now.text !== known && version === null) return;
    if (version !== null) {
      if (now.text === sent) {
        confirmed.add(key);
        drop(key);
        return;
      }
      put(key, { ...now, base: version, tried: [], phase: phaseOf(now) });
      schedule(key);
      return;
    }
    const theirs = conflictOf(failure?.error);
    if (!theirs) {
      put(key, { ...now, phase: now.text.length > max ? "over" : "failed", ...explain(failure?.error) });
    } else if (now.tried.includes(theirs.notes)) {
      // Era un envío propio cuya respuesta se perdió: se sigue desde ahí.
      put(key, { ...now, base: theirs.notesVersion, tried: [], phase: phaseOf(now) });
      flush(key);
    } else {
      put(key, { ...now, tried: [], theirs, phase: phaseOf({ ...now, theirs }) });
    }
  }

  const of = (campaignIds: readonly string[]) => [...entries].filter(([, entry]) => campaignIds.includes(entry.campaignId));

  return {
    /** `saved` es lo que se sabe guardado; solo importa si todavía no hay borrador. */
    edit(target: Target, text: string, saved: Saved): void {
      const key = keyOf(target);
      const before = entries.get(key);
      confirmed.delete(key);
      const settled = !before || (!running.has(key) && !before.theirs && before.tried.length === 0 && before.base === saved.notesVersion);
      if (settled && text === saved.notes) {
        drop(key);
        return;
      }
      const entry = { ...target, base: saved.notesVersion, tried: [], ...before, text, message: undefined, full: undefined };
      const phase = phaseOf(entry);
      put(key, { ...entry, phase: phase === "waiting" && running.has(key) ? "saving" : phase });
      if (phase === "waiting") schedule(key);
    },
    flush: (target: Target) => flush(keyOf(target)),
    /** Manda lo pendiente de esas campañas. Lo de otras cuentas no se toca. */
    sync: (campaignIds: readonly string[]) => of(campaignIds).forEach(([key]) => flush(key)),
    resolve(target: Target, choice: Resolution): void {
      const key = keyOf(target);
      const entry = entries.get(key);
      if (!entry?.theirs) return;
      if (choice === "theirs") {
        drop(key);
        return;
      }
      const text = choice === "mine" ? entry.text : [entry.theirs.notes, entry.text].filter(Boolean).join("\n\n");
      const next = { ...entry, text, base: entry.theirs.notesVersion, theirs: undefined, tried: [] };
      put(key, { ...next, phase: phaseOf(next) });
      flush(key);
    },
    /** Olvida los borradores de esas campañas, incluso los que escribió otra pestaña. */
    discard(campaignIds: readonly string[]): void {
      of(campaignIds).forEach(([key]) => drop(key));
      for (const [key] of storage.load()) if (campaignIds.some((id) => key.startsWith(`${id}/`))) storage.clear(key);
    },
    /** Cuántas quedan sin guardar, contando las de otras pestañas. */
    unsaved: (campaignIds: readonly string[]) =>
      new Set(
        [...entries.keys(), ...storage.load().map(([key]) => key)].filter((key) => campaignIds.some((id) => key.startsWith(`${id}/`))),
      ).size,
    /** No manda ni escribe más nada. Los borradores quedan. */
    stop: () => {
      stopped = true;
      timers.forEach((timer) => clearTimeout(timer));
    },
    snapshot: () => snapshot,
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
  };
}

export type Notes = ReturnType<typeof createNotes>;
export const entryOf = (entries: ReadonlyMap<string, NoteEntry>, target: Target) => entries.get(keyOf(target));
export const isConfirmed = (confirmed: ReadonlySet<string>, target: Target) => confirmed.has(keyOf(target));
