import { Icon, Spinner } from "./Icon.tsx";
import { useFocusFallback } from "./useFocusFallback.ts";

export type NoticeKind = "waking" | "offline" | "expired" | "error";

const MESSAGES: Record<NoticeKind, { text: string; action?: string }> = {
  waking: { text: "Despertando el servidor, puede tardar un minuto.", action: "Reintentar" },
  offline: { text: "Sin conexión. Podés consultar lo que ya se cargó." },
  expired: { text: "Tu sesión venció. Entrá de nuevo para seguir.", action: "Volver a entrar" },
  error: { text: "No pudimos cargar tu registro.", action: "Reintentar" },
};

interface NoticeProps {
  kind: NoticeKind | null;
  text?: string | undefined;
  onAction?: () => void;
}

/** Queda siempre montado, para que el lector de pantalla anuncie el cambio. */
export function Notice({ kind, text, onAction }: NoticeProps) {
  return (
    <div className="notice-slot" role={kind === "expired" ? "alert" : "status"}>
      {kind && <Message kind={kind} text={text} onAction={onAction} />}
    </div>
  );
}

function Message({ kind, text, onAction }: { kind: NoticeKind; text: string | undefined; onAction: (() => void) | undefined }) {
  const block = useFocusFallback();
  const message = MESSAGES[kind];
  return (
    <div className={`notice ${kind}`} ref={block}>
      {kind === "waking" ? <Spinner /> : <Icon name={kind === "offline" ? "offline" : "warning"} />}
      <span className="msg">{text ?? message.text}</span>
      {onAction && message.action && (
        <button type="button" className="btn" onClick={onAction}>
          {message.action}
        </button>
      )}
    </div>
  );
}
