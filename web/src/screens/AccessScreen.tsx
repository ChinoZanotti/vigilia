import "@fontsource/google-sans/latin-500.css";
import type { LoginError } from "@vigilia/shared/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router";
import { request, RequestFailure } from "../api/client.ts";
import { useOnline, useSlow } from "../api/status.ts";
import symbol from "../assets/simbolo.svg";
import { GoogleButton, type GoogleButtonState } from "../components/GoogleButton.tsx";
import { Notice } from "../components/Notice.tsx";
import { forgetCampaigns } from "../registry/known.ts";
import { writeHint } from "../session/hint.ts";
import type { AccessState } from "../session/useLeave.ts";
import { useTitle } from "./Screen.tsx";

const MESSAGES: Record<LoginError, string> = {
  cancelado: "Cancelaste el ingreso.",
  fallo: "No pudimos iniciar sesión. Probá de nuevo.",
  espera: "Hiciste muchos intentos. Esperá un minuto.",
};
// Lo que venga en la dirección solo elige un texto de esta lista.
const messageFor = (reason: string | null) =>
  reason !== null && Object.hasOwn(MESSAGES, reason) ? MESSAGES[reason as LoginError] : null;

export function AccessScreen() {
  useTitle("Vigilia");
  const [params] = useSearchParams();
  const state = useLocation().state as AccessState | null;
  const client = useQueryClient();
  const online = useOnline();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => request("/api/health", { signal }),
    gcTime: 0,
  });
  const awake = health.isSuccess;
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async ({ signal }) => {
      await request("/api/me", { signal });
      // Antes de navegar: el marco lee el indicio al montarse.
      writeHint("yes");
      return true;
    },
    enabled: awake,
    gcTime: 0,
  });
  const signedOut = me.error instanceof RequestFailure && me.error.code === "unauthenticated";
  useEffect(() => {
    if (!signedOut) return;
    writeHint(null);
    forgetCampaigns();
    // Quien entre después en esta pestaña puede ser otra persona.
    client.removeQueries({ queryKey: ["campaigns"] });
    client.removeQueries({ queryKey: ["records"] });
  }, [signedOut, client]);
  const slow = useSlow(online && health.isPending);

  if (me.isSuccess) return <Navigate to="/" replace />;

  let button: GoogleButtonState = "ready";
  if (!online) button = "offline";
  else if (health.isPending) button = slow ? "waking" : "busy";
  // Puede que ya haya sesión: ofrecer Google antes de saberlo haría entrar dos veces.
  else if (me.isPending) button = "busy";
  const down = online && health.isError;
  // Sin esto aparecería el botón de Google sin explicar por qué no entró quien ya tenía sesión.
  const unsure = online && me.isError && !signedOut;
  const limited = me.error instanceof RequestFailure && me.error.code === "rate_limited" ? me.error.message : null;
  const message = down ? "El servidor no responde." : unsure ? (limited ?? "No pudimos comprobar tu sesión.") : messageFor(params.get("error"));
  // Recién cuando contesta el servidor: así cambia el aviso ya montado y el lector de pantalla lo anuncia.
  const deleted = !message && state?.deleted === true && !health.isPending;
  return (
    <main className="access">
      <div className="brand">
        <img src={symbol} alt="" width={120} height={120} />
        <h1 tabIndex={-1}>Vigilia</h1>
        <p>Marcá los lugares de ISS Vanguard que visitaste y guardá tus notas.</p>
      </div>
      <Notice kind={message ? "error" : deleted ? "done" : null} text={message ?? (deleted ? "Borramos tu cuenta." : undefined)} {...((down || unsure) && { onAction: () => void (down ? health : me).refetch() })} />
      {!down && <GoogleButton state={button} onClick={() => writeHint("pending")} />}
      <p className="hint">Si no te deja entrar, abrí Vigilia en el navegador del teléfono.</p>
      <p className="hint">App no oficial. No afiliada a Awaken Realms</p>
      <Link className="link" to="/privacidad" state={{ inside: true }}>
        Privacidad
      </Link>
    </main>
  );
}
