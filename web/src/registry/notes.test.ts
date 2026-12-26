import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Draft, DraftStorage } from "./drafts.ts";
import { createNotes, entryOf, isConfirmed } from "./notes.ts";

const target = { campaignId: "c", placeId: "p" };
const none = { notes: "", notesVersion: 0 };
class Conflict extends Error {
  readonly theirs: typeof none;
  constructor(theirs: typeof none) {
    super("conflicto");
    this.theirs = theirs;
  }
}

interface Phone {
  drafts: Map<string, Draft>;
  tabs: ((key: string) => void)[];
  blocked: boolean;
}
const newPhone = (stored: Record<string, Draft> = {}): Phone => ({ drafts: new Map(Object.entries(stored)), tabs: [], blocked: false });

/** Una pestaña. Con el mismo `device`, dos pestañas del mismo teléfono. */
function setup(stored: Record<string, Draft> = {}, device = newPhone(stored)) {
  const phone = device.drafts;
  let own: ((key: string) => void) | undefined;
  // El navegador avisa a las otras pestañas, no a la que escribió.
  const tell = (key: string) => device.tabs.filter((tab) => tab !== own).forEach((tab) => tab(key));
  const storage: DraftStorage = {
    load: () => [...phone],
    read: (key) => phone.get(key) ?? null,
    write: (key, { text, base, tried }) => {
      if (device.blocked) return false;
      phone.set(key, { text, base, tried });
      tell(key);
      return true;
    },
    clear: (key, text) => {
      if (text !== undefined && phone.get(key)?.text !== text) return;
      phone.delete(key);
      tell(key);
    },
    watch: (notify) => {
      own = notify;
      device.tabs.push(notify);
    },
  };
  const calls: { note: typeof none; resolve: (version: number) => void; reject: (error: Error) => void }[] = [];
  const state = { online: true };
  const onSettledElsewhere = vi.fn();
  const notes = createNotes({
    save: (_target, note) => new Promise((resolve, reject) => calls.push({ note, resolve, reject })),
    conflictOf: (error) => (error instanceof Conflict ? error.theirs : null),
    explain: (error) => ({ message: (error as Error).message, full: false }),
    onSettledElsewhere,
    storage,
    isOnline: () => state.online,
    max: 20,
  });
  const entry = () => entryOf(notes.snapshot().entries, target);
  return { notes, calls, phone, state, entry, device, onSettledElsewhere };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("guarda al dejar de escribir, y el borrador queda en el teléfono hasta que se confirma", async () => {
  const { notes, calls, phone, entry } = setup();
  notes.edit(target, "ho", none);
  await vi.advanceTimersByTimeAsync(1_000);
  notes.edit(target, "hola", none);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(calls).toHaveLength(0);
  expect(phone.get("c/p")?.text).toBe("hola");
  await vi.advanceTimersByTimeAsync(500);
  expect(calls.map((call) => call.note)).toEqual([{ notes: "hola", notesVersion: 0 }]);
  expect(phone.size).toBe(1);
  calls[0]?.resolve(1);
  await settle();
  expect(phone.size).toBe(0);
  expect(entry()).toBeUndefined();
  expect(isConfirmed(notes.snapshot().confirmed, target)).toBe(true);
});

it("lo escrito mientras viaja un pedido sale después, sobre la versión nueva", async () => {
  const { notes, calls, phone } = setup();
  notes.edit(target, "uno", none);
  notes.flush(target);
  notes.edit(target, "uno y dos", none);
  notes.flush(target);
  expect(calls).toHaveLength(1);
  calls[0]?.resolve(1);
  await settle();
  expect(phone.get("c/p")).toMatchObject({ text: "uno y dos", base: 1 });
  await vi.advanceTimersByTimeAsync(1_500);
  expect(calls[1]?.note).toEqual({ notes: "uno y dos", notesVersion: 1 });
});

it("sin conexión conserva el texto y lo manda al volver", () => {
  const { notes, calls, state, entry } = setup();
  state.online = false;
  notes.edit(target, "hola", none);
  notes.flush(target);
  expect(calls).toHaveLength(0);
  expect(entry()?.text).toBe("hola");
  state.online = true;
  notes.sync(["c"]);
  expect(calls).toHaveLength(1);
});

it("si falla, conserva el texto y se puede reintentar", async () => {
  const { notes, calls, phone, entry } = setup();
  notes.edit(target, "hola", none);
  notes.flush(target);
  calls[0]?.reject(new Error("sin lugar"));
  await settle();
  expect(entry()).toMatchObject({ text: "hola", phase: "failed", message: "sin lugar" });
  expect(phone.get("c/p")?.text).toBe("hola");
  notes.flush(target);
  expect(calls).toHaveLength(2);
});

it("al abrir manda los borradores propios y no toca los de otra cuenta", () => {
  const { notes, calls, phone } = setup({
    "c/p": { text: "mío", base: 2, tried: [] },
    "ajena/p": { text: "de otra cuenta", base: 0, tried: [] },
  });
  notes.sync(["c"]);
  expect(calls.map((call) => call.note)).toEqual([{ notes: "mío", notesVersion: 2 }]);
  notes.discard(["c"]);
  expect([...phone.keys()]).toEqual(["ajena/p"]);
});

it("no manda una nota pasada del máximo hasta que se acorta", async () => {
  const { notes, calls, entry } = setup();
  notes.edit(target, "x".repeat(21), none);
  notes.flush(target);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(calls).toHaveLength(0);
  expect(entry()?.phase).toBe("over");
  notes.edit(target, "x".repeat(20), none);
  await vi.advanceTimersByTimeAsync(1_500);
  expect(calls).toHaveLength(1);
});

it("volver al texto guardado no deja nada pendiente", async () => {
  const { notes, calls, phone } = setup();
  const saved = { notes: "hola", notesVersion: 3 };
  notes.edit(target, "hola!", saved);
  notes.edit(target, "hola", saved);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(calls).toHaveLength(0);
  expect(phone.size).toBe(0);
});

it("si se perdió la respuesta de un envío propio, no lo toma como conflicto", async () => {
  const { notes, calls, entry } = setup();
  notes.edit(target, "uno", none);
  notes.flush(target);
  calls[0]?.reject(new Error("sin red"));
  await settle();
  notes.edit(target, "uno y dos", none);
  notes.flush(target);
  calls[1]?.reject(new Conflict({ notes: "uno", notesVersion: 1 }));
  await settle();
  expect(calls[2]?.note).toEqual({ notes: "uno y dos", notesVersion: 1 });
  expect(entry()?.phase).toBe("saving");
});

it("si se descarta mientras viaja, no reaparece", async () => {
  const { notes, calls, phone, entry } = setup();
  notes.edit(target, "hola", none);
  notes.flush(target);
  notes.discard(["c"]);
  calls[0]?.reject(new Error("sin red"));
  await settle();
  expect(entry()).toBeUndefined();
  expect(phone.size).toBe(0);
});

const choices = [
  ["mine", "mía", 5],
  ["merge", "otra\n\nmía", 5],
] as const;

async function conflicted(theirs = { notes: "otra", notesVersion: 5 }) {
  const all = setup();
  all.notes.edit(target, "mía", none);
  all.notes.flush(target);
  all.calls[0]?.reject(new Conflict(theirs));
  await settle();
  expect(all.entry()).toMatchObject({ phase: "conflict", text: "mía", theirs });
  return all;
}

it.each(choices)("conflicto: «%s» manda lo elegido sobre la versión guardada", async (choice, text, version) => {
  const { notes, calls } = await conflicted();
  notes.resolve(target, choice);
  expect(calls[1]?.note).toEqual({ notes: text, notesVersion: version });
});

it("conflicto: usar la guardada borra el borrador sin mandar nada", async () => {
  const { notes, calls, phone, entry } = await conflicted();
  notes.resolve(target, "theirs");
  expect(calls).toHaveLength(1);
  expect(phone.size).toBe(0);
  expect(entry()).toBeUndefined();
});

it("conflicto: seguir escribiendo no manda nada hasta elegir", async () => {
  const { notes, calls, entry } = await conflicted();
  notes.edit(target, "mía y más", none);
  await vi.advanceTimersByTimeAsync(5_000);
  notes.sync(["c"]);
  expect(calls).toHaveLength(1);
  expect(entry()).toMatchObject({ phase: "conflict", text: "mía y más" });
});

it("conflicto: si juntas se pasan del máximo, no se pierde nada y espera", async () => {
  const { notes, calls, phone, entry } = await conflicted({ notes: "x".repeat(18), notesVersion: 5 });
  notes.resolve(target, "merge");
  expect(calls).toHaveLength(1);
  expect(entry()?.phase).toBe("over");
  expect(phone.get("c/p")).toMatchObject({ text: `${"x".repeat(18)}\n\nmía`, base: 5 });
});

it("una pestaña vieja no pisa lo que se siguió escribiendo en otra", async () => {
  const old = setup();
  old.notes.edit(target, "hola", none);
  old.notes.flush(target);
  old.calls[0]?.reject(new Error("sin red"));
  await settle();
  const fresh = setup({}, old.device);
  fresh.notes.edit(target, "hola y más", none);
  // La vieja se entera y, al volver a mirarla, manda lo nuevo.
  expect(old.entry()?.text).toBe("hola y más");
  old.notes.sync(["c"]);
  expect(old.calls[1]?.note.notes).toBe("hola y más");
  expect(old.phone.get("c/p")?.text).toBe("hola y más");
});

it("si otra pestaña cambió la nota mientras viajaba un pedido, no se pierde lo nuevo", async () => {
  const one = setup();
  const two = setup({}, one.device);
  one.notes.edit(target, "uno", none);
  one.notes.flush(target);
  two.notes.edit(target, "uno y dos", none);
  one.calls[0]?.resolve(1);
  await settle();
  expect(one.phone.get("c/p")).toMatchObject({ text: "uno y dos", base: 1 });
  await vi.advanceTimersByTimeAsync(1_500);
  expect([...one.calls.slice(1), ...two.calls].map((call) => call.note.notes)).toContain("uno y dos");
});

it("si otra pestaña terminó de guardar, esta suelta el borrador y avisa", async () => {
  const one = setup();
  const two = setup({}, one.device);
  one.notes.edit(target, "hola", none);
  expect(two.entry()?.text).toBe("hola");
  one.notes.flush(target);
  one.calls[0]?.resolve(1);
  await settle();
  expect(two.entry()).toBeUndefined();
  expect(two.onSettledElsewhere).toHaveBeenCalledOnce();
});

it("cuenta lo que falta guardar también en otras pestañas", () => {
  const one = setup();
  const phone = one.device;
  phone.drafts.set("c/q", { text: "de otra pestaña", base: 0, tried: [] });
  phone.drafts.set("ajena/p", { text: "de otra cuenta", base: 0, tried: [] });
  one.notes.edit(target, "hola", none);
  expect(one.notes.unsaved(["c"])).toBe(2);
});

it("con el almacenamiento bloqueado sigue en memoria, y lo dice", async () => {
  const { notes, calls, device, entry, phone } = setup();
  device.blocked = true;
  notes.edit(target, "hola", none);
  expect(entry()).toMatchObject({ text: "hola", stored: false });
  notes.flush(target);
  calls[0]?.reject(new Error("sin red"));
  await settle();
  expect(entry()).toMatchObject({ text: "hola", phase: "failed" });
  expect(phone.size).toBe(0);
});

it("al frenar no manda ni escribe nada más", async () => {
  const { notes, calls, phone } = setup();
  notes.edit(target, "hola", none);
  notes.flush(target);
  notes.stop();
  phone.clear();
  calls[0]?.reject(new Error("sin sesión"));
  await settle();
  notes.sync(["c"]);
  expect(calls).toHaveLength(1);
  expect(phone.size).toBe(0);
});
