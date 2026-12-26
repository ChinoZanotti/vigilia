import type { Campaign, PlaceRecord } from "@vigilia/shared/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { request, RequestFailure } from "../api/client.ts";
import { useOnline, useSlow } from "../api/status.ts";
import type { NoticeKind } from "../components/Notice.tsx";

/** Leer los registros tiene un tope de 60 por hora: lo leído vale unos minutos. */
const FRESH = 5 * 60_000;

export interface Registry {
  campaign: Campaign | null;
  /** null mientras no se conoce: nunca se muestra "no visitado" sin saberlo. */
  records: ReadonlyMap<string, PlaceRecord> | null;
  notice: { kind: NoticeKind; text?: string } | null;
  /** La API respondió que no hay sesión. */
  signedOut: boolean;
  retry: () => void;
}

export function useRegistry(): Registry {
  const client = useQueryClient();
  const online = useOnline();
  const campaigns = useQuery({
    queryKey: ["campaigns"],
    queryFn: async ({ signal }) => (await request<{ campaigns: Campaign[] }>("/api/campaigns", { signal })).campaigns,
    staleTime: FRESH,
  });
  const campaign = campaigns.data?.[0] ?? null;
  const records = useQuery({
    queryKey: ["records", campaign?.id],
    queryFn: async ({ signal }) =>
      (await request<{ records: PlaceRecord[] }>(`/api/campaigns/${campaign?.id ?? ""}/records`, { signal })).records,
    enabled: campaign !== null,
    staleTime: FRESH,
  });

  const byPlace = useMemo(() => (records.data ? new Map(records.data.map((r) => [r.placeId, r])) : null), [records.data]);
  const error = campaigns.error ?? records.error;
  const waiting = online && !error && byPlace === null;
  // Si ya había fallado, se avisa enseguida: con otra pausa parecería que el botón no hizo nada.
  const retrying = waiting && campaigns.errorUpdateCount + records.errorUpdateCount > 0;
  const slow = useSlow(waiting);
  const signedOut = error instanceof RequestFailure && error.code === "unauthenticated";

  let notice: Registry["notice"] = null;
  if (!online) notice = { kind: "offline" };
  else if (signedOut) notice = { kind: "expired" };
  else if (slow || retrying) notice = { kind: "waking" };
  else if (error instanceof RequestFailure && error.code === "rate_limited") notice = { kind: "error", text: error.message };
  else if (error) notice = { kind: "error" };

  return {
    campaign,
    records: byPlace,
    notice,
    signedOut,
    retry: () => {
      // Se cancela lo que esté esperando: si no, el botón no haría nada hasta el próximo reintento.
      void client.cancelQueries().then(() => client.refetchQueries({ type: "active", stale: true }));
    },
  };
}
