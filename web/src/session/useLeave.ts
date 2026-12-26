import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { setActiveId } from "../registry/active.ts";
import { forgetCampaigns } from "../registry/known.ts";
import { writeHint } from "./hint.ts";

/** Lo que Acceso tiene que contar al llegar. */
export interface AccessState {
  deleted?: boolean;
}

/**
 * Sale de la cuenta: `close` la cierra o la borra en el servidor y, apenas confirma, corre `onClosed` y no queda en
 * el teléfono nada de ella. Si `close` falla, la sesión sigue abierta.
 */
export function useLeave() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return async (close: () => Promise<void>, onClosed: () => void, state: AccessState = {}) => {
    await close();
    onClosed();
    writeHint(null);
    setActiveId(null);
    forgetCampaigns();
    await navigate("/acceso", { replace: true, state });
    client.removeQueries({ queryKey: ["campaigns"] });
    client.removeQueries({ queryKey: ["records"] });
  };
}
