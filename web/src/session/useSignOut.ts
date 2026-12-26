import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { request } from "../api/client.ts";
import { setActiveId } from "../registry/active.ts";
import { forgetCampaigns } from "../registry/known.ts";
import { writeHint } from "./hint.ts";

/** `onClosed` corre apenas el servidor confirma. Cierra la sesión en el servidor y no deja en el teléfono nada de la cuenta. Si falla, la sesión sigue abierta. */
export function useSignOut() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return async (onClosed: () => void) => {
    await request("/api/auth/logout", { method: "POST" });
    onClosed();
    writeHint(null);
    setActiveId(null);
    forgetCampaigns();
    await navigate("/acceso", { replace: true });
    client.removeQueries({ queryKey: ["campaigns"] });
    client.removeQueries({ queryKey: ["records"] });
  };
}
