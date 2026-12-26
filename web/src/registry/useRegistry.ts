import type { Campaign, PlaceRecord, SavedRecord } from "@vigilia/shared/api";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { request, RequestFailure } from "../api/client.ts";
import { useOnline, useSlow } from "../api/status.ts";
import type { NoticeKind } from "../components/Notice.tsx";
import type { ToastMessage } from "../components/Toast.tsx";
import { getActiveId, setActiveId, subscribeActiveId } from "./active.ts";
import { placeName } from "./names.ts";
import { createSaver, pendingFor, type Failed, type Target } from "./saver.ts";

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
  notice: { kind: NoticeKind; text?: string } | null;
  /** Lo que hace el botón del aviso. */
  onNotice: () => void;
  /** La API respondió que no hay sesión. */
  signedOut: boolean;
  /** Hay conexión y sesión: se puede guardar. */
  canSave: boolean;
  /** Hay marcas viajando. */
  saving: boolean;
  mark: (placeId: string, visited: boolean) => void;
}

const hasCode = (error: unknown, code: string) => error instanceof RequestFailure && error.code === code;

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

async function saveVisited(client: QueryClient, { campaignId, placeId }: Target, visited: boolean) {
  const path = `/api/campaigns/${campaignId}/places/${placeId}/visited`;
  const saved = await request<SavedRecord>(path, { method: "PUT", body: { visited } });
  const records = await patchQuery<PlaceRecord[]>(client, recordsKey(campaignId), (old) => {
    const before = old.find((record) => record.placeId === placeId);
    return [...old.filter((record) => record !== before), { notes: before?.notes ?? "", ...saved }];
  });
  if (!records) return;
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
      save: (target, visited) => saveVisited(client, target, visited),
      // Sin sesión o sin campaña no sirve insistir.
      canRetry: (error) => !hasCode(error, "unauthenticated") && !hasCode(error, "not_found"),
      onFailed(target, _visited, error) {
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
        // Sin una respuesta entera no se sabe si llegó a guardarse.
        if (error instanceof RequestFailure && (error.code === null || error.status >= 500)) {
          void client.invalidateQueries({ queryKey: recordsKey(target.campaignId) });
        }
        const reason = hasCode(error, "rate_limited") ? ` ${(error as RequestFailure).message}` : "";
        notify({ text: failedText(saver.failed()) + reason, action: { label: "Reintentar", run: retry } });
      },
    });
    // Los avisos siguen a la vista aunque se corte la conexión: hay que mirarla al tocar.
    const change = (target: Target, visited: boolean): boolean => {
      if (navigator.onLine) saver.set(target, visited);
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

/** Lleva el foco a la fila de un lugar o, si no está o no se puede usar, al título. */
function focusRow(placeId: string) {
  const row = document.getElementById(`visitado-${placeId}`);
  const usable = row instanceof HTMLButtonElement && !row.disabled;
  (usable ? row : document.querySelector("h1"))?.focus({ preventScroll: true });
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
  const campaigns = useQuery({
    queryKey: CAMPAIGNS,
    queryFn: async ({ signal }) => {
      const list = (await request<{ campaigns: Campaign[] }>("/api/campaigns", { signal })).campaigns;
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
    queryFn: async ({ signal }) =>
      (await request<{ records: PlaceRecord[] }>(`/api/campaigns/${campaignId ?? ""}/records`, { signal })).records,
    enabled: campaign !== null,
    staleTime: FRESH,
  });
  const { change, retry: retryMarks, pending, failed } = useMarks(client, notify, signIn);

  const byPlace = useMemo(() => {
    if (!records.data || !campaignId) return null;
    const map = new Map(records.data.map((record) => [record.placeId, record]));
    for (const key of pending.keys()) {
      const placeId = key.slice(key.indexOf("/") + 1);
      const visited = pendingFor(pending, { campaignId, placeId });
      if (visited === undefined) continue;
      map.set(placeId, { placeId, notes: "", notesVersion: 0, ...map.get(placeId), visited });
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
  const slowSaving = useSlow(online && pending.size > 0);
  const signedOut = hasCode(error, "unauthenticated");

  // Si al releer resulta que sí se había guardado, no hay nada que reintentar.
  const unsaved = failed.filter(
    ({ campaignId: id, placeId, visited }) => id !== campaignId || !byPlace || (byPlace.get(placeId)?.visited ?? false) !== visited,
  );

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
  }
  else if (slow || retrying) notice = { kind: "waking" };
  else if (slowSaving) notice = { kind: "saving" };
  else if (error instanceof RequestFailure && error.code === "rate_limited") notice = { kind: "error", text: error.message };
  else if (error) notice = { kind: "error" };
  else if (unsaved.length > 0) {
    notice = { kind: "error", text: failedText(unsaved) };
    onNotice = retryMarks;
  }

  return {
    campaigns: campaigns.data ?? null,
    campaign,
    records: byPlace,
    notice,
    signedOut,
    canSave: online && !signedOut,
    onNotice,
    saving: pending.size > 0,
    mark(placeId, visited) {
      if (!campaignId) return;
      const target = { campaignId, placeId };
      if (!change(target, visited)) return;
      notify({
        text: `${visited ? "Marcado como visitado" : "Ya no figura como visitado"}: ${placeName(placeId)}`,
        action: {
          label: "Deshacer",
          run: () => {
            change(target, !visited);
            focusRow(placeId);
          },
        },
      });
    },
  };
}
