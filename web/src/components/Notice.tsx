import { Icon, Spinner, type IconName } from "./Icon.tsx";
import { useFocusFallback } from "./useFocusFallback.ts";

export type NoticeKind = "waking" | "saving" | "offline" | "expired" | "error" | "done";

const ICONS: Partial<Record<NoticeKind, IconName>> = { offline: "offline", done: "check" };
const MESSAGES: Record<NoticeKind, { text: string; action?: string }> = {
  waking: { text: "Despertando el servidor, puede tardar un minuto.", action: "Reintentar" },
  saving: { text: "Guardando. El servidor está despertando, puede tardar un minuto." },
  offline: { text: "Sin conexión. No podés marcar hasta que vuelva." },
  expired: { text: "Tu sesión venció. Entrá de nuevo para seguir.", action: "Volver a entrar" },
  error: { text: "No pudimos cargar tu registro.", action: "Reintentar" },
  done: { text: "Listo." },
};

interface NoticeProps {
  kind: NoticeKind | null;
  text?: string | undefined;
  /** Reemplaza el texto del botón. */
  action?: string | undefined;
  onAction?: (() => void) | undefined;
}

/** Queda siempre montado, para que el lector de pantalla anuncie el cambio. */
export function Notice({ kind, text, action, onAction }: NoticeProps) {
  return (
    <div className="notice-slot" role={kind === "expired" ? "alert" : "status"}>
      {kind && <Message kind={kind} text={text} action={action} onAction={onAction} />}
    </div>
  );
}

function Message({ kind, text, action, onAction }: NoticeProps & { kind: NoticeKind }) {
  const block = useFocusFallback();
  const message = MESSAGES[kind];
  return (
    <div className={`notice ${kind}`} ref={block}>
      {kind === "waking" || kind === "saving" ? <Spinner /> : <Icon name={ICONS[kind] ?? "warning"} />}
      <span className="msg">{text ?? message.text}</span>
      {onAction && message.action && (
        <button type="button" className="btn" onClick={onAction}>
          {action ?? message.action}
        </button>
      )}
    </div>
  );
}
