import type { Campaign, CrewMember, PlaceRecord } from "@vigilia/shared/api";
import { useQueryClient } from "@tanstack/react-query";
import { request, RequestFailure } from "../api/client.ts";
import { crewKey } from "../crew/useCrew.ts";
import { getActiveId, setActiveId } from "./active.ts";
import { CAMPAIGNS, patchQuery, recordsKey, type Notify } from "./useRegistry.ts";

/** Crear, renombrar y borrar. Si algo falla, la promesa se rechaza con un texto para mostrar en la hoja. */
export function useCampaignActions(notify: Notify, onRemoved: (id: string) => void) {
  const client = useQueryClient();

  const update = (change: (list: Campaign[]) => Campaign[]) => patchQuery<Campaign[]>(client, CAMPAIGNS, change);

  /** Sin conexión ni se intenta: así se sabe que no se guardó. */
  async function send<T>(...args: Parameters<typeof request>): Promise<T> {
    if (!navigator.onLine) throw new Error("Sin conexión. Probá cuando vuelva.");
    return request<T>(...args);
  }

  function explain(error: unknown, fallback: string): Error {
    if (error instanceof Error && !(error instanceof RequestFailure)) return error;
    // Pudo haberse guardado, o la lista cambió en otro dispositivo.
    void client.invalidateQueries({ queryKey: CAMPAIGNS });
    if (!(error instanceof RequestFailure) || error.code === null) return new Error(fallback);
    if (error.code === "bad_request") return new Error("Ese nombre no sirve. Probá con otro.");
    if (error.code === "unauthenticated") return new Error("Tu sesión venció. Entrá de nuevo para seguir.");
    if (error.code === "not_found") return new Error("Esa campaña ya no existe.");
    return new Error(error.code === "internal" ? fallback : error.message);
  }

  return {
    create: async (name: string): Promise<void> => {
      try {
        const created = await send<Campaign>("/api/campaigns", { method: "POST", body: { name } });
        // Recién creada no tiene nada: no hace falta leerlo.
        client.setQueryData<PlaceRecord[]>(recordsKey(created.id), []);
        client.setQueryData<CrewMember[]>(crewKey(created.id), []);
        await update((list) => [...list, created]);
        setActiveId(created.id);
        notify({ text: `Creaste «${created.name}». Ya es tu campaña activa.` });
      } catch (error) {
        throw explain(error, "El servidor no respondió. Fijate si se creó antes de probar de nuevo.");
      }
    },
    rename: async (id: string, name: string): Promise<void> => {
      try {
        const renamed = await send<Campaign>(`/api/campaigns/${id}`, { method: "PATCH", body: { name } });
        await update((list) => list.map((campaign) => (campaign.id === id ? renamed : campaign)));
      } catch (error) {
        throw explain(error, "No se pudo cambiar. Probá de nuevo.");
      }
    },
    remove: async ({ id, name }: Campaign): Promise<void> => {
      try {
        await send(`/api/campaigns/${id}`, { method: "DELETE" });
      } catch (error) {
        // Ya no estaba: se borró en un intento anterior o desde otro dispositivo.
        if (!(error instanceof RequestFailure) || error.code !== "not_found") throw explain(error, "No se pudo borrar. Probá de nuevo.");
      }
      const next = (client.getQueryData<Campaign[]>(CAMPAIGNS) ?? []).filter((campaign) => campaign.id !== id).at(-1);
      const wasActive = getActiveId() === id;
      if (wasActive && next) setActiveId(next.id);
      await update((list) => list.filter((campaign) => campaign.id !== id));
      client.removeQueries({ queryKey: recordsKey(id) });
      client.removeQueries({ queryKey: crewKey(id) });
      onRemoved(id);
      notify({ text: `Borraste «${name}».${wasActive && next ? ` Ahora estás en «${next.name}».` : ""}` });
    },
  };
}
