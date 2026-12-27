import type { AbilityPriority, CrewMember, Priority } from "@vigilia/shared/api";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useMatch, useNavigate } from "react-router";
import { request, RequestFailure } from "../api/client.ts";
import { subscribeOnline, useOnline, useSlow } from "../api/status.ts";
import { createQueue, type Unsaved } from "../registry/queue.ts";
import { CAMPAIGNS, hasCode, patchQuery, until, type Notify, type Registry } from "../registry/useRegistry.ts";
import { applyWish, changeBetween, isGranted, mergeWish, type Wish } from "./members.ts";
import { abilityName, SECTION_NAMES } from "./text.ts";

const FRESH = 5 * 60_000;
export const crewKey = (campaignId: string | undefined) => ["crew", campaignId] as const;
/** Son de la cuenta, pero se piden por campaña: así nunca se mezclan con las de otra que haya entrado en otra pestaña. */
const prioritiesKey = (campaignId: string | undefined) => ["priorities", campaignId] as const;

export interface CrewRegistry {
  /** Tripulantes de la campaña activa. null mientras no se conocen: nunca se muestra cero sin saberlo. */
  crew: readonly CrewMember[] | null;
  /** De la cuenta. null mientras no se conocen; sin entrada, sin marcar. */
  priorities: ReadonlyMap<string, Priority> | null;
  /** Por qué no se puede guardar ahora. */
  blocked: string | null;
  notice: Registry["notice"];
  onNotice: () => void;
  saving: boolean;
  settle: () => Promise<void>;
  /** `recruited`: salió una carta. Si no, ya estaba en la tripulación. */
  add: (member: Omit<CrewMember, "id">, recruited: boolean) => void;
  update: (member: CrewMember, after: Pick<CrewMember, "section" | "rank">) => void;
  remove: (member: CrewMember) => void;
  /** Sin prioridad, la deja sin marcar. */
  prioritize: (abilityId: string, priority: Priority | undefined) => void;
}

interface Target {
  campaignId: string;
  memberId: string;
}
interface PriorityTarget {
  campaignId: string;
  abilityId: string;
}
const keyOf = ({ campaignId, memberId }: Target) => `${campaignId}/${memberId}`;

async function saveWish(client: QueryClient, { campaignId, memberId }: Target, wish: Wish): Promise<void> {
  const list = `/api/campaigns/${campaignId}/crew`;
  const one = `${list}/${memberId}`;
  const remember = (saved: Wish) => patchQuery<CrewMember[]>(client, crewKey(campaignId), (old) => applyWish(old, saved));
  if (wish.how === "remove") {
    try {
      await request(one, { method: "DELETE" });
    } catch (error) {
      // Ya no estaba, que es lo que se quería.
      if (!hasCode(error, "not_found")) throw error;
    }
    await remember(wish);
    return;
  }
  if (wish.how === "change") {
    const member = await request<CrewMember>(one, { method: "PATCH", body: wish.change });
    await remember({ how: "add", member });
    return;
  }
  let member = await request<CrewMember>(list, { method: "POST", body: wish.member });
  // Un intento anterior pudo haber llegado con otros datos: el alta no pisa lo que encuentra.
  const change = changeBetween(member, wish.member);
  if (change) member = await request<CrewMember>(one, { method: "PATCH", body: change });
  await remember({ how: "add", member });
}

async function savePriority(client: QueryClient, { campaignId, abilityId }: PriorityTarget, priority: Priority | null): Promise<void> {
  await request(`/api/campaigns/${campaignId}/priorities/${abilityId}`, { method: "PUT", body: { priority } });
  // Lo leído desde las otras campañas quedó viejo.
  client.removeQueries({ queryKey: ["priorities"], predicate: ({ queryKey }) => queryKey[1] !== campaignId });
  await patchQuery<AbilityPriority[]>(client, prioritiesKey(campaignId), (old) => [
    ...old.filter((saved) => saved.abilityId !== abilityId),
    ...(priority ? [{ abilityId, priority }] : []),
  ]);
}

const FINAL = ["unauthenticated", "not_found", "crew_limit", "bad_request"];
const rules = {
  canRetry: (error: unknown) => !FINAL.some((code) => hasCode(error, code)),
  // Sin una respuesta entera no se sabe si llegó a guardarse.
  isUncertain: (error: unknown) => error instanceof RequestFailure && (error.code === null || error.status >= 500),
};

const failedText = (members: readonly Unsaved<Target, Wish>[], priorities: readonly Unsaved<PriorityTarget, Priority | null>[]) => {
  const total = members.length + priorities.length;
  if (total > 1) return `No se pudieron guardar ${total} cambios.`;
  const wish = members[0]?.value;
  if (wish) return `No se pudo ${wish.how === "remove" ? "quitar" : "guardar"}: ${abilityName(wish.member.abilityId)}.`;
  return `No se pudo guardar la prioridad: ${abilityName(priorities[0]?.target.abilityId ?? "")}.`;
};

/** Se ve al instante, se guarda en orden y vuelve atrás si no se pudo. */
function useQueues(client: QueryClient, notify: Notify, signIn: () => void) {
  const [queues] = useState(() => {
    const explain = (error: unknown) => {
      if (hasCode(error, "unauthenticated")) {
        void client.invalidateQueries({ queryKey: CAMPAIGNS });
        notify({ text: "No se guardó el cambio. Tu sesión venció.", action: { label: "Volver a entrar", run: signIn } });
        return;
      }
      const reason = hasCode(error, "rate_limited") ? ` ${(error as RequestFailure).message}` : "";
      notify({ text: failedText(members.failed(), priorities.failed()) + reason, action: { label: "Reintentar", run: retry } });
    };
    const members = createQueue<Target, Wish>({
      ...rules,
      keyOf,
      save: (target, wish) => saveWish(client, target, wish),
      onFailed({ campaignId }, wish, error, unsure) {
        const name = abilityName(wish.member.abilityId);
        const gone = hasCode(error, "not_found");
        if (unsure || gone) void client.invalidateQueries({ queryKey: crewKey(campaignId) });
        if (gone) {
          // Falta la campaña o el tripulante: al releer se sabe cuál.
          void client.invalidateQueries({ queryKey: CAMPAIGNS });
          notify({ text: wish.how === "change" ? `Ya no está en tu tripulación: ${name}` : `No se guardó: ${name}` });
        } else if (hasCode(error, "crew_limit")) notify({ text: (error as RequestFailure).message });
        else if (hasCode(error, "bad_request")) notify({ text: `No se guardó: ${name}` });
        else explain(error);
      },
    });
    const priorities = createQueue<PriorityTarget, Priority | null>({
      ...rules,
      keyOf: ({ abilityId }) => abilityId,
      save: (target, priority) => savePriority(client, target, priority),
      onFailed({ campaignId, abilityId }, _priority, error, unsure) {
        if (unsure) void client.invalidateQueries({ queryKey: prioritiesKey(campaignId) });
        // La campaña ya no está o la sesión es de otra cuenta.
        if (hasCode(error, "not_found")) void client.invalidateQueries({ queryKey: CAMPAIGNS });
        if (hasCode(error, "not_found") || hasCode(error, "bad_request")) notify({ text: `No se guardó la prioridad: ${abilityName(abilityId)}` });
        else explain(error);
      },
    });
    const retry = () => {
      if (!navigator.onLine) {
        notify({ text: "Sin conexión. Probá cuando vuelva." });
        return;
      }
      members.retry();
      priorities.retry();
    };
    /** Los avisos con Deshacer siguen a la vista aunque se corte la conexión: hay que mirarla al tocar. */
    const online = () => {
      if (!navigator.onLine) notify({ text: "Sin conexión. No se guardó el cambio." });
      return navigator.onLine;
    };
    const wish = (campaignId: string, next: Wish): boolean => {
      if (!online()) return false;
      const target = { campaignId, memberId: next.member.id };
      members.set(target, mergeWish(members.pending().get(keyOf(target))?.value, next));
      return true;
    };
    const prioritize = (target: PriorityTarget, priority: Priority | null) => {
      if (online()) priorities.set(target, priority);
    };
    return { members, priorities, retry, wish, prioritize };
  });
  return {
    ...queues,
    pendingMembers: useSyncExternalStore(queues.members.subscribe, queues.members.pending),
    failedMembers: useSyncExternalStore(queues.members.subscribe, queues.members.failed),
    pendingPriorities: useSyncExternalStore(queues.priorities.subscribe, queues.priorities.pending),
    failedPriorities: useSyncExternalStore(queues.priorities.subscribe, queues.priorities.failed),
  };
}

/** Tripulación de la campaña activa y prioridades de la cuenta. Se leen recién al entrar a la sección. */
export function useCrew(registry: Registry, notify: Notify): CrewRegistry {
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnline();
  const here = useMatch("/tripulacion/*") !== null;
  const { members, priorities, retry, wish, prioritize, ...queued } = useQueues(client, notify, () => void navigate("/acceso"));
  const campaignId = registry.campaign?.id;
  const enabled = here && campaignId !== undefined;
  const crew = useQuery({
    queryKey: crewKey(campaignId),
    queryFn: async ({ signal }) => {
      const { crew: list } = await request<{ crew: CrewMember[] }>(`/api/campaigns/${campaignId ?? ""}/crew`, { signal });
      members.forget(({ target, value }) => target.campaignId === campaignId && isGranted(list, value));
      return list;
    },
    enabled,
    staleTime: FRESH,
  });
  const saved = useQuery({
    queryKey: prioritiesKey(campaignId),
    queryFn: async ({ signal }) => {
      const { priorities: list } = await request<{ priorities: AbilityPriority[] }>(`/api/campaigns/${campaignId ?? ""}/priorities`, { signal });
      priorities.forget(({ target, value }) => (list.find(({ abilityId }) => abilityId === target.abilityId)?.priority ?? null) === value);
      return list;
    },
    enabled,
    staleTime: FRESH,
  });

  const { pendingMembers, pendingPriorities, failedMembers, failedPriorities } = queued;
  const shownCrew = useMemo(() => {
    if (!crew.data) return null;
    const mine = [...pendingMembers.values()].filter(({ target }) => target.campaignId === campaignId);
    return mine.reduce<readonly CrewMember[]>((list, { value }) => applyWish(list, value), crew.data);
  }, [crew.data, campaignId, pendingMembers]);
  const shownPriorities = useMemo(() => {
    if (!saved.data) return null;
    const map = new Map(saved.data.map(({ abilityId, priority }) => [abilityId, priority]));
    for (const { target, value } of pendingPriorities.values()) {
      if (value) map.set(target.abilityId, value);
      else map.delete(target.abilityId);
    }
    return map;
  }, [saved.data, pendingPriorities]);

  const error = crew.error ?? saved.error;
  // Sin sesión o sin campaña: al releer la lista se avisa y se pasa a otra.
  const lost = hasCode(error, "not_found") || hasCode(error, "unauthenticated") ? error : null;
  useEffect(() => {
    if (lost) void client.invalidateQueries({ queryKey: CAMPAIGNS });
  }, [lost, client]);

  const waiting = enabled && online && !error && (!shownCrew || !shownPriorities);
  const retrying = waiting && crew.errorUpdateCount + saved.errorUpdateCount > 0;
  const slow = useSlow(waiting);
  const pending = pendingMembers.size + pendingPriorities.size;
  const slowSaving = useSlow(online && pending > 0);

  let notice: CrewRegistry["notice"] = null;
  let onNotice = registry.reload;
  if (slow || retrying) notice = { kind: "waking" };
  else if (slowSaving) notice = { kind: "saving" };
  else if (here && error) {
    const limited = hasCode(error, "rate_limited");
    notice = { kind: "error", text: limited ? error.message : crew.error ? "No pudimos cargar tu tripulación." : "No pudimos cargar tus prioridades." };
  } else if (failedMembers.length + failedPriorities.length > 0) {
    notice = { kind: "error", text: failedText(failedMembers, failedPriorities) };
    onNotice = retry;
  }

  let blocked: string | null = null;
  if (!online) blocked = "Sin conexión. Probá cuando vuelva.";
  else if (!registry.canSave) blocked = "Tu sesión venció. Entrá de nuevo para seguir.";

  /** Guarda y ofrece volver a como estaba. */
  const change = (next: Wish, undo: Wish, text: string) => {
    if (!campaignId || !wish(campaignId, next)) return false;
    notify({ text: `${text}: ${abilityName(next.member.abilityId)}`, action: { label: "Deshacer", run: () => void wish(campaignId, undo) } });
    return true;
  };

  return {
    crew: shownCrew,
    priorities: shownPriorities,
    blocked,
    notice,
    onNotice,
    saving: pending > 0,
    settle: () =>
      until(
        [members.subscribe, priorities.subscribe, subscribeOnline],
        () => !navigator.onLine || members.pending().size + priorities.pending().size === 0,
      ),
    add(data, recruited) {
      const member = { ...data, id: crypto.randomUUID() };
      const section = SECTION_NAMES[member.section];
      if (!change({ how: "add", member }, { how: "remove", member }, recruited ? `Reclutaste para ${section}` : `Agregaste a ${section}`)) return;
      // Si la misma alta había fallado, volver a hacerla a mano es reintentarla: con las dos quedaría repetido.
      members.forget(
        ({ target, value }) =>
          value.how === "add" && target.campaignId === campaignId && value.member.abilityId === member.abilityId && value.member.section === member.section,
      );
    },
    update(before, after) {
      const changed = changeBetween(before, after);
      const member = { ...before, section: after.section, rank: after.rank };
      const back = changeBetween(member, before);
      if (changed && back) change({ how: "change", member, change: changed }, { how: "change", member: before, change: back }, "Guardaste el cambio");
    },
    remove(member) {
      change({ how: "remove", member }, { how: "add", member }, `Quitaste de ${SECTION_NAMES[member.section]}`);
    },
    prioritize(abilityId, priority) {
      if (campaignId) prioritize({ campaignId, abilityId }, priority ?? null);
    },
  };
}
