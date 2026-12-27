import type { Campaign, PlaceRecord, SavedRecord } from "@vigilia/shared/api";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useMatch, useNavigate } from "react-router";
import { LIMITS } from "@vigilia/shared/limits";
import { clean } from "@vigilia/shared/text";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { request, RequestFailure } from "../api/client.ts";
import { subscribeOnline, useOnline, useSlow } from "../api/status.ts";
import type { NoteStatus } from "../components/NotesField.tsx";
import type { NoticeKind } from "../components/Notice.tsx";
import type { ToastMessage } from "../components/Toast.tsx";
import { getActiveId, setActiveId, subscribeActiveId } from "./active.ts";
import { phoneDrafts } from "./drafts.ts";
import { knownCampaigns, rememberCampaigns } from "./known.ts";
import { placeName } from "./names.ts";
import { createNotes, entryOf, isConfirmed, type NoteEntry, type Resolution } from "./notes.ts";
import { applyMark, bodyOf, createSaver, isSaved, pendingFor, type Failed, type Mark, type Target } from "./saver.ts";

/** Leer los registros tiene un tope de 60 por hora: lo leído vale unos minutos. */
const FRESH = 5 * 60_000;
export const CAMPAIGNS = ["campaigns"] as const;
export const recordsKey = (campaignId: string | undefined) => ["records", campaignId] as const;

export type Notify = (message: ToastMessage) => void;

export interface Registry {
  /** null mientras no se conocen. */
  campaigns: readonly Campaign[] | null;
  campaign: Campaign | null;
  /** null mientras no se conoce: nunca se muestra "no visitado" sin saberlo. */
  records: ReadonlyMap<string, PlaceRecord> | null;
  /** No se conocen y no se están cargando. */
  loadFailed: boolean;
  notice: { kind: NoticeKind; text?: string; action?: string } | null;
  /** Lo que hace el botón del aviso. */
  onNotice: () => void;
  /** Vuelve a pedir lo que falta o quedó viejo. */
  reload: () => void;
  /** La API respondió que no hay sesión. */
  signedOut: boolean;
  /** Hay conexión y sesión: se puede guardar. */
  canSave: boolean;
  /** Hay marcas o notas guardándose. */
  saving: boolean;
  mark: (placeId: string, visited: boolean) => void;
  /** «Nada pendiente», solo sobre un visitado. */
  markDone: (placeId: string, done: boolean) => void;
  noteOf: (placeId: string) => NoteView;
  hasNote: (placeId: string) => boolean;
  editNote: (placeId: string, text: string) => void;
  /** Guarda ya, sin esperar la pausa. */
  flushNote: (placeId: string) => void;
  retryNote: (placeId: string) => void;
  resolveNote: (placeId: string, choice: Resolution) => void;
  /** Notas de esta cuenta que solo están en el teléfono, incluidas las de otras pestañas. */
  unsavedNotes: () => number;
  syncNotes: () => void;
  /** Manda lo pendiente y espera a que termine, se haya podido guardar o no. */
  settle: () => Promise<void>;
  /** Sin campañas indicadas, las de toda la cuenta. */
  discardNotes: (campaignIds?: readonly string[]) => void;
  /** Deja de guardar notas, sin borrarlas. */
  stopNotes: () => void;
}

interface NoteView {
  value: string;
  status: NoteStatus;
  message?: string | undefined;
  theirs?: NoteEntry["theirs"];
}

/** Se cumple apenas `done` da verdadero, mirando con cada aviso. */
export function until(sources: readonly ((notify: () => void) => () => void)[], done: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    let stops: (() => void)[] = [];
    const check = () => {
      if (!done()) return;
      stops.forEach((stop) => stop());
      resolve();
    };
    stops = sources.map((subscribe) => subscribe(check));
    check();
  });
}

export const hasCode = (error: unknown, code: string) => error instanceof RequestFailure && error.code === code;

/**
 * Cambia lo guardado en memoria sin que lo pise una lectura que salió antes. Si había una en curso o
 * pendiente, se vuelve a pedir: podía traer otra novedad.
 */
export async function patchQuery<T>(client: QueryClient, queryKey: readonly unknown[], change: (old: T) => T): Promise<T | undefined> {
  const state = client.getQueryState(queryKey);
  const unsettled = state !== undefined && (state.fetchStatus !== "idle" || state.isInvalidated);
  await client.cancelQueries({ queryKey });
  const next = client.setQueryData<T>(queryKey, (old) => (old === undefined ? undefined : change(old)));
  if (unsettled) void client.invalidateQueries({ queryKey });
  return next;
}

async function saveMark(client: QueryClient, { campaignId, placeId }: Target, mark: Mark) {
  const path = `/api/campaigns/${campaignId}/places/${placeId}/visited`;
  const saved = await request<SavedRecord>(path, { method: "PUT", body: bodyOf[mark] });
  const records = await patchQuery<PlaceRecord[]>(client, recordsKey(campaignId), (old) => {
    const before = old.find((record) => record.placeId === placeId);
    // La respuesta no trae el texto. Si la nota cambió en otro lado, tomar la versión nueva con el texto viejo
    // haría que el próximo guardado la pise: se conserva la versión conocida y se relee.
    const known = { notes: before?.notes ?? "", notesVersion: before?.notesVersion ?? 0 };
    return [...old.filter((record) => record !== before), { ...saved, ...known }];
  });
  if (!records) return;
  if (records.find((record) => record.placeId === placeId)?.notesVersion !== saved.notesVersion) void client.invalidateQueries({ queryKey: recordsKey(campaignId) });
  const total = records.filter((record) => record.visited).length;
  await patchQuery<Campaign[]>(client, CAMPAIGNS, (old) => old.map((c) => (c.id === campaignId ? { ...c, visited: total } : c)));
}

const failedText = (failed: readonly Failed[]) =>
  failed.length === 1 && failed[0]
    ? `No se pudo guardar ${placeName(failed[0].placeId)}.`
    : `No se pudieron guardar ${failed.length} lugares.`;

/** Marcas: se ven al instante, se guardan en orden y vuelven atrás si no se pudo. */
function useMarks(client: QueryClient, notify: Notify, signIn: () => void) {
  const [marks] = useState(() => {
    const saver = createSaver({
      save: (target, mark) => saveMark(client, target, mark),
      // Sin sesión o sin campaña no sirve insistir.
      canRetry: (error) => !hasCode(error, "unauthenticated") && !hasCode(error, "not_found"),
      // Sin una respuesta entera no se sabe si llegó a guardarse.
      isUncertain: (error) => error instanceof RequestFailure && (error.code === null || error.status >= 500),
      onFailed(target, _mark, error, unsure) {
        const place = placeName(target.placeId);
        if (hasCode(error, "unauthenticated")) {
          void client.invalidateQueries({ queryKey: CAMPAIGNS });
          notify({ text: `No se guardó ${place}. Tu sesión venció.`, action: { label: "Volver a entrar", run: signIn } });
          return;
        }
        if (hasCode(error, "not_found")) {
          void client.invalidateQueries({ queryKey: CAMPAIGNS });
          notify({ text: `No se guardó el cambio en ${place}.` });
          return;
        }
        if (unsure) void client.invalidateQueries({ queryKey: recordsKey(target.campaignId) });
        const reason = hasCode(error, "rate_limited") ? ` ${(error as RequestFailure).message}` : "";
        notify({ text: failedText(saver.failed()) + reason, action: { label: "Reintentar", run: retry } });
      },
    });
    // Los avisos siguen a la vista aunque se corte la conexión: hay que mirarla al tocar.
    const change = (target: Target, mark: Mark): boolean => {
      if (navigator.onLine) saver.set(target, mark);
      else notify({ text: `Sin conexión. No se cambió ${placeName(target.placeId)}.` });
      return navigator.onLine;
    };
    const retry = () => {
      if (navigator.onLine) saver.retry();
      else notify({ text: "Sin conexión. Probá cuando vuelva." });
    };
    return { saver, change, retry };
  });
  return {
    ...marks,
    pending: useSyncExternalStore(marks.saver.subscribe, marks.saver.pending),
    failed: useSyncExternalStore(marks.saver.subscribe, marks.saver.failed),
  };
}

async function saveNote(client: QueryClient, { campaignId, placeId }: Target, note: Pick<PlaceRecord, "notes" | "notesVersion">) {
  const remember = (saved: PlaceRecord) =>
    patchQuery<PlaceRecord[]>(client, recordsKey(campaignId), (old) => {
      const before = old.find((record) => record.placeId === placeId);
      // Las marcas tienen su propio guardado y pueden ser más nuevas que esta respuesta: las dos salen del mismo lado.
      return [...old.filter((record) => record !== before), { ...saved, visited: (before ?? saved).visited, done: (before ?? saved).done }];
    });
  try {
    const path = `/api/campaigns/${campaignId}/places/${placeId}/notes`;
    const saved = await request<SavedRecord>(path, { method: "PUT", body: note });
    await remember({ ...saved, notes: note.notes });
    return saved.notesVersion;
  } catch (error) {
    if (error instanceof RequestFailure && error.current) await remember(error.current);
    throw error;
  }
}

function explainNote(error: unknown): { message: string; full: boolean } {
  const full = hasCode(error, "notes_quota");
  let message = "No se pudo guardar. Tu texto sigue acá.";
  if (hasCode(error, "unauthenticated")) message = EXPIRED;
  else if (hasCode(error, "not_found")) message = "Esta campaña ya no existe.";
  else if (full) message = (error as RequestFailure).message;
  // La espera puede ser de horas: hay que saber que no se pierde.
  else if (hasCode(error, "rate_limited")) message = `${(error as RequestFailure).message} Tu texto queda en este teléfono.`;
  return { message, full };
}

const EXPIRED = "Tu sesión venció. Queda en este teléfono.";
const NOT_STORED = "No se pudo guardar ni en este teléfono. No cierres la app.";

function useNotes(client: QueryClient) {
  const [notes] = useState(() =>
    createNotes({
      save: (target, note) => saveNote(client, target, note),
      conflictOf: (error) => (error instanceof RequestFailure ? (error.current ?? null) : null),
      explain(error) {
        // Al releer la lista se muestra qué pasó con la sesión o la campaña.
        if (hasCode(error, "unauthenticated") || hasCode(error, "not_found")) void client.invalidateQueries({ queryKey: CAMPAIGNS });
        return explainNote(error);
      },
      // Se relee al volver a mirar la pantalla: hacerlo con cada guardado ajeno agotaría el tope de lecturas.
      onSettledElsewhere: ({ campaignId }) => void client.invalidateQueries({ queryKey: recordsKey(campaignId), refetchType: "none" }),
      storage: phoneDrafts,
      isOnline: () => navigator.onLine,
      max: LIMITS.notes,
    }),
  );
  return { notes, ...useSyncExternalStore(notes.subscribe, notes.snapshot) };
}

/** Lleva el foco al primero de estos botones que esté y se pueda usar o, si no hay, al título. */
function focusFirst(ids: readonly string[]) {
  const usable = ids.map((id) => document.getElementById(id)).find((found) => found instanceof HTMLButtonElement && !found.disabled);
  (usable ?? document.querySelector("h1"))?.focus({ preventScroll: true });
}

interface RegistryOptions {
  notify: Notify;
  /** Ya usaba la app en este teléfono: si su campaña no está, es que la borró desde otro lado. */
  returning: boolean;
}

export function useRegistry({ notify, returning }: RegistryOptions): Registry {
  const client = useQueryClient();
  const navigate = useNavigate();
  const signIn = () => void navigate("/acceso");
  const online = useOnline();
  const activeId = useSyncExternalStore(subscribeActiveId, getActiveId);
  const { saver, change, retry: retryMarks, pending, failed } = useMarks(client, notify, signIn);
  const campaigns = useQuery({
    queryKey: CAMPAIGNS,
    queryFn: async ({ signal }) => {
      const list = (await request<{ campaigns: Campaign[] }>("/api/campaigns", { signal })).campaigns;
      rememberCampaigns(list.map(({ id }) => id));
      const before = getActiveId();
      const newest = list.at(-1);
      if (newest && !list.some((campaign) => campaign.id === before)) {
        setActiveId(newest.id);
        const seen = client.getQueryData<Campaign[]>(CAMPAIGNS) !== undefined;
        if (before && (returning || seen)) {
          notify({ text: `La campaña que tenías abierta ya no existe. Ahora estás en «${newest.name}».` });
        }
      }
      return list;
    },
    staleTime: FRESH,
  });
  const campaign = campaigns.data?.find(({ id }) => id === activeId) ?? campaigns.data?.at(-1) ?? null;
  const campaignId = campaign?.id;
  const records = useQuery({
    queryKey: recordsKey(campaignId),
    queryFn: async ({ signal }) => {
      const { records: list } = await request<{ records: PlaceRecord[] }>(`/api/campaigns/${campaignId ?? ""}/records`, { signal });
      saver.forget((failure) => failure.campaignId === campaignId && isSaved(list.find((record) => record.placeId === failure.placeId), failure.mark));
      return list;
    },
    enabled: campaign !== null,
    staleTime: FRESH,
  });

  const { notes, entries, confirmed } = useNotes(client);
  const here = useMatch("/lugares/:placeId")?.params.placeId;

  const byPlace = useMemo(() => {
    if (!records.data || !campaignId) return null;
    const map = new Map(records.data.map((record) => [record.placeId, record]));
    for (const key of pending.keys()) {
      const placeId = key.slice(key.indexOf("/") + 1);
      const mark = pendingFor(pending, { campaignId, placeId });
      if (!mark) continue;
      const before = map.get(placeId);
      map.set(placeId, { placeId, notes: "", notesVersion: 0, ...before, ...applyMark(before, mark) });
    }
    return map;
  }, [records.data, campaignId, pending]);

  // La borraron desde otro dispositivo: al releer la lista se pasa a otra.
  const lost = hasCode(records.error, "not_found") ? records.error : null;
  useEffect(() => {
    if (lost) void client.invalidateQueries({ queryKey: CAMPAIGNS });
  }, [lost, client]);

  const error = campaigns.error ?? records.error;
  const waiting = online && !error && byPlace === null;
  // Si ya había fallado, se avisa enseguida: con otra pausa parecería que el botón no hizo nada.
  const retrying = waiting && campaigns.errorUpdateCount + records.errorUpdateCount > 0;
  const slow = useSlow(waiting);
  const signedOut = hasCode(error, "unauthenticated");
  const canSave = online && !signedOut;

  // En el teléfono puede haber borradores de otra cuenta: solo cuentan los de estas campañas.
  const ownIds = campaigns.data?.map(({ id }) => id) ?? [];
  const drafts = [...entries.values()].filter((entry) => ownIds.includes(entry.campaignId));
  const savingNotes = canSave && drafts.some(({ phase }) => phase === "waiting" || phase === "saving");
  const slowSaving = useSlow(online && (pending.size > 0 || drafts.some(({ phase }) => phase === "saving")));
  const owned = ownIds.join();
  useEffect(() => {
    if (!owned || !canSave) return;
    const sync = () => notes.sync(owned.split(","));
    // Al abrir y al recuperar la conexión; y al bloquear el teléfono o volver, sin esperar la pausa.
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [notes, owned, canSave]);

  // Si al releer resulta que sí se había guardado, no hay nada que reintentar.
  const unsaved = failed.filter(({ campaignId: id, placeId, mark }) => id !== campaignId || !byPlace || !isSaved(byPlace.get(placeId), mark));

  const reload = () => {
    // Se cancela lo que esté esperando: si no, el botón no haría nada hasta el próximo reintento.
    void client.cancelQueries().then(() => client.refetchQueries({ type: "active", stale: true }));
  };

  let notice: Registry["notice"] = null;
  let onNotice = reload;
  if (!online) notice = { kind: "offline" };
  else if (signedOut) {
    notice = { kind: "expired" };
    onNotice = signIn;
  } else if (slow || retrying) notice = { kind: "waking" };
  else if (slowSaving) notice = { kind: "saving" };
  else if (error instanceof RequestFailure && error.code === "rate_limited") notice = { kind: "error", text: error.message };
  else if (error) notice = { kind: "error" };
  else if (unsaved.length > 0) {
    notice = { kind: "error", text: failedText(unsaved) };
    onNotice = retryMarks;
  }

  // La nota que se está viendo ya muestra su estado.
  const elsewhere = drafts.filter((entry) => entry.placeId !== here || entry.campaignId !== campaignId);
  const stuck = elsewhere.find(({ phase, full }) => phase === "conflict" || phase === "over" || full);
  const failedNotes = elsewhere.filter(({ phase }) => phase === "failed");
  const titleOf = (entry: NoteEntry) => {
    const other = entry.campaignId === campaignId ? undefined : campaigns.data?.find(({ id }) => id === entry.campaignId);
    return { other, title: `La nota de ${placeName(entry.placeId)}${other ? ` en «${other.name}»` : ""}` };
  };
  if (!notice && stuck) {
    const { title, other } = titleOf(stuck);
    const problem = stuck.phase === "conflict" ? "tiene dos versiones." : stuck.phase === "over" ? "es muy larga y no se guardó." : "no se guardó: no queda espacio.";
    notice = { kind: "error", text: `${title} ${problem}`, action: "Ver nota" };
    onNotice = () => {
      setActiveId(stuck.campaignId);
      if (other) notify({ text: `Ahora estás en «${other.name}».` });
      void navigate(`/lugares/${stuck.placeId}`);
    };
  } else if (!notice && failedNotes[0]) {
    const where = failedNotes.every(({ stored }) => stored) ? "en este teléfono" : "solo en esta pantalla: no cierres la app";
    const text =
      failedNotes.length === 1
        ? `${titleOf(failedNotes[0]).title} no se guardó. Queda ${where}.`
        : `${failedNotes.length} notas sin guardar. Quedan ${where}.`;
    notice = { kind: "error", text };
    onNotice = () => notes.sync(ownIds);
  }

  /** Guarda una marca y ofrece volver a como estaba. */
  const markWithUndo = (placeId: string, mark: Mark, undo: Mark, text: string, focus: readonly string[]) => {
    if (!campaignId) return;
    const to = { campaignId, placeId };
    if (!change(to, mark)) return;
    notify({
      text: `${text}: ${placeName(placeId)}`,
      action: {
        label: "Deshacer",
        run: () => {
          change(to, undo);
          focusFirst(focus);
        },
      },
    });
  };
  const target = (placeId: string): Target => ({ campaignId: campaignId ?? "", placeId });
  const savedNote = (placeId: string) => {
    if (!records.data) return null;
    return records.data.find((record) => record.placeId === placeId) ?? { notes: "", notesVersion: 0 };
  };
  const noteOf = (placeId: string): NoteView => {
    const entry = entryOf(entries, target(placeId));
    if (!entry) {
      const saved = savedNote(placeId);
      if (!saved && !online) return { value: "", status: "unavailable", message: "Sin conexión. Tu nota se carga cuando vuelva." };
      if (!saved) return { value: "", status: error ? "unavailable" : "loading" };
      return { value: saved.notes, status: isConfirmed(confirmed, target(placeId)) ? "saved" : "idle" };
    }
    const { text: value, theirs, phase, message } = entry;
    if (phase === "conflict") return { value, theirs, status: "conflict" };
    if (phase === "over") return { value, status: "error" };
    if (!entry.stored && (!canSave || phase === "failed")) return { value, status: "error", message: NOT_STORED };
    if (!online) return { value, status: "offline" };
    if (signedOut) return { value, status: "error", message: EXPIRED };
    return phase === "failed" ? { value, status: "error", message } : { value, status: "pending" };
  };

  return {
    campaigns: campaigns.data ?? null,
    campaign,
    records: byPlace,
    loadFailed: byPlace === null && (!online || Boolean(error)),
    notice,
    signedOut,
    canSave,
    onNotice,
    reload,
    saving: pending.size > 0 || savingNotes,
    noteOf,
    hasNote: (placeId) => (entryOf(entries, target(placeId))?.text ?? savedNote(placeId)?.notes ?? "") !== "",
    editNote(placeId, typed) {
      // Igual que la API: si no, lo guardado no coincidiría con lo escrito.
      const text = clean(typed);
      // Con un borrador alcanza para seguir escribiendo, aunque no se haya cargado lo guardado.
      const saved = savedNote(placeId) ?? entryOf(entries, target(placeId))?.theirs;
      if (campaignId && (saved || entryOf(entries, target(placeId)))) notes.edit(target(placeId), text, saved ?? { notes: "", notesVersion: -1 });
    },
    flushNote: (placeId) => notes.flush(target(placeId)),
    retryNote: (placeId) => (entryOf(entries, target(placeId)) ? notes.flush(target(placeId)) : reload()),
    resolveNote(placeId, choice) {
      const to = target(placeId);
      const entry = entryOf(entries, to);
      notes.resolve(to, choice);
      if (choice === "merge" || !entry?.theirs) return;
      const lost = choice === "theirs" ? entry.text : entry.theirs.notes;
      notify({
        text: choice === "theirs" ? "Quedó la nota guardada." : "Quedó la nota de este teléfono.",
        action: {
          label: "Deshacer",
          run: () => {
            const now = client.getQueryData<PlaceRecord[]>(recordsKey(to.campaignId))?.find((record) => record.placeId === placeId);
            notes.edit(to, lost, now ?? { notes: "", notesVersion: 0 });
          },
        },
      });
    },
    unsavedNotes: () => notes.unsaved([...knownCampaigns(), ...ownIds]),
    syncNotes: () => notes.sync(ownIds),
    settle() {
      notes.sync(ownIds);
      const working = ({ campaignId: id, phase }: NoteEntry) => ownIds.includes(id) && (phase === "waiting" || phase === "saving");
      return until(
        [saver.subscribe, notes.subscribe, subscribeOnline],
        // Sin conexión, lo que falta no sale hasta que vuelva: no tiene sentido esperarlo.
        () => !navigator.onLine || (saver.pending().size === 0 && ![...notes.snapshot().entries.values()].some(working)),
      );
    },
    discardNotes: (campaignIds = [...knownCampaigns(), ...ownIds]) => notes.discard(campaignIds),
    stopNotes: notes.stop,
    mark(placeId, visited) {
      const focus = [`visitado-${placeId}`];
      if (visited) {
        // Si un cambio en viaje, o uno que falló, pudo haber puesto «nada pendiente», conservarlo lo haría volver.
        const mayBeDone =
          pendingFor(pending, target(placeId)) !== undefined ||
          failed.some((failure) => failure.campaignId === campaignId && failure.placeId === placeId && failure.mark === "done");
        markWithUndo(placeId, mayBeDone ? "reopened" : "visited", "unvisited", "Marcado como visitado", focus);
        return;
      }
      const wasDone = byPlace?.get(placeId)?.done ?? false;
      const text = wasDone ? "Se quitaron «Visitado» y «Nada pendiente»" : "Ya no figura como visitado";
      markWithUndo(placeId, "unvisited", wasDone ? "done" : "reopened", text, focus);
    },
    markDone(placeId, done) {
      const focus = [`pendiente-${placeId}`, `visitado-${placeId}`];
      if (done) markWithUndo(placeId, "done", "reopened", "Nada pendiente", focus);
      else markWithUndo(placeId, "reopened", "done", "Se quitó «Nada pendiente»", focus);
    },
  };
}
