import { Link } from "react-router";
import { Icon, type IconName } from "./Icon.tsx";
import { useFocusFallback } from "./useFocusFallback.ts";

interface EmptyStateProps {
  title: string;
  icon?: IconName;
  actionLabel: string;
  actionTo?: string;
  onAction?: () => void;
}

export function EmptyState({ title, icon = "planet", actionLabel, actionTo, onAction }: EmptyStateProps) {
  const block = useFocusFallback();
  return (
    <div className="empty" ref={block}>
      <Icon name={icon} size={40} />
      <h2>{title}</h2>
      {actionTo ? (
        <Link className="btn" to={actionTo}>
          {actionLabel}
        </Link>
      ) : (
        <button type="button" className="btn" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
