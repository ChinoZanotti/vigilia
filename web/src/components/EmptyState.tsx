import { Link } from "react-router";
import { Icon, type IconName } from "./Icon.tsx";
import { useFocusFallback } from "./useFocusFallback.ts";

interface EmptyStateProps {
  title: string;
  text?: string;
  icon?: IconName;
  /** Sin esto no lleva botón. */
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
}

export function EmptyState({ title, text, icon = "planet", actionLabel, actionTo, onAction }: EmptyStateProps) {
  const block = useFocusFallback();
  return (
    <div className="empty" ref={block}>
      <Icon name={icon} size={40} />
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {actionLabel && (actionTo ? (
        <Link className="btn" to={actionTo}>
          {actionLabel}
        </Link>
      ) : (
        <button type="button" className="btn" onClick={onAction}>
          {actionLabel}
        </button>
      ))}
    </div>
  );
}
