import type { ReactNode } from "react";

export function TopBar({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="top">
      <h1 tabIndex={-1}>{title}</h1>
      {children}
    </header>
  );
}
