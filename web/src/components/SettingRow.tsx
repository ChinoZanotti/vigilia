import type { ReactNode } from "react";
import { Link } from "react-router";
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

interface SettingActionProps {
  label: string;
  icon: IconName;
  busy?: boolean;
  danger?: boolean;
  /** Abre una hoja. */
  dialog?: boolean;
  onClick: () => void;
}

/** Fila de Ajustes que se toca entera. */
export function SettingAction({ label, icon, busy = false, danger = false, dialog = false, onClick }: SettingActionProps) {
  return (
    <li className={danger ? "setting danger" : "setting"}>
      <button type="button" className="go" aria-haspopup={dialog ? "dialog" : undefined} aria-disabled={busy || undefined} onClick={() => !busy && onClick()}>
        <Icon name={icon} />
        <span className="name">{label}</span>
        <Icon name="next" />
      </button>
    </li>
  );
}

/** Fila de Ajustes que lleva a otra pantalla. */
export function SettingLink({ label, to }: { label: string; to: string }) {
  return (
    <li className="setting">
      <Link className="go" to={to} state={{ inside: true }}>
        <span className="name">{label}</span>
        <Icon name="next" />
      </Link>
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
