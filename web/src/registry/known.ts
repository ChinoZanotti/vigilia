import { remembered } from "../session/remembered.ts";

// Campañas de la última cuenta reconocida, solo los ids. Dicen qué borradores son suyos aunque la lista no
// cargue (sesión vencida) o la campaña se haya borrado desde otro dispositivo.
const store = remembered("vigilia:campanas");

export const knownCampaigns = (): string[] => store.read()?.split(",").filter(Boolean) ?? [];

export function rememberCampaigns(ids: readonly string[]): void {
  const before = knownCampaigns();
  // Sin ninguna en común es otra cuenta: lo de la anterior no es suyo.
  const same = ids.some((id) => before.includes(id));
  store.write([...new Set([...(same ? before : []), ...ids])].join());
}

export const forgetCampaigns = () => store.write(null);
