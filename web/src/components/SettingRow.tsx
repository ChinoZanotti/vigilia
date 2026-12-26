import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon.tsx";

/** Fila de Ajustes con acciones propias. */
export function SettingRow({ label, detail, children }: { label: string; detail: string; children: ReactNode }) {
  return (
    <li className="setting">
      <span className="name">
        {label}
        <small>{detail}</small>
      </span>
      {children}
    </li>
  );
}

/** Fila de Ajustes que se toca entera. */
export function SettingAction({ label, icon, busy, onClick }: { label: string; icon: IconName; busy: boolean; onClick: () => void }) {
  return (
    <li className="setting">
      <button type="button" className="go" aria-disabled={busy || undefined} onClick={() => !busy && onClick()}>
        <Icon name={icon} />
        <span className="name">{label}</span>
        <Icon name="next" />
      </button>
    </li>
  );
}

export function IconButton({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button type="button" className="icon-btn" aria-label={label} aria-haspopup="dialog" onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}
