import logo from "../assets/google-g.png";
import { Spinner } from "./Icon.tsx";

export type GoogleButtonState = "ready" | "waking" | "busy" | "offline";

const LABELS: Record<GoogleButtonState, string> = {
  ready: "Continuar con Google",
  waking: "Despertando el servidor…",
  busy: "Conectando…",
  offline: "Continuar con Google",
};

export function GoogleButton({ state, onClick }: { state: GoogleButtonState; onClick: () => void }) {
  const content = (
    <>
      {state === "waking" || state === "busy" ? <Spinner /> : <img src={logo} alt="" width={20} height={20} />}
      {LABELS[state]}
    </>
  );
  return (
    <div className="stack">
      {state === "ready" ? (
        // Enlace común: sale de la app hacia la API, que lleva a Google.
        <a className="google" href="/api/auth/google" onClick={onClick}>
          {content}
        </a>
      ) : (
        <button type="button" className="google" disabled>
          {content}
        </button>
      )}
      <p className="hint" role="status">
        {state === "offline" && "Necesitás conexión para entrar."}
        {state === "waking" && "Puede tardar un minuto."}
      </p>
    </div>
  );
}
