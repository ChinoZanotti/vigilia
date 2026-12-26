import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { request } from "../api/client.ts";
import { setActiveId } from "../registry/active.ts";
import { writeHint } from "./hint.ts";

/** Cierra la sesión en el servidor y no deja en el teléfono nada de la cuenta. Si falla, la sesión sigue abierta. */
export function useSignOut() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    await request("/api/auth/logout", { method: "POST" });
    writeHint(null);
    setActiveId(null);
    await navigate("/acceso", { replace: true });
    client.removeQueries({ queryKey: ["campaigns"] });
    client.removeQueries({ queryKey: ["records"] });
  };
}
