import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Icon } from "./Icon.tsx";

interface TopBarProps {
  title: string;
  /** Título en monoespaciada, para los códigos de los lugares. */
  code?: boolean;
  subtitle?: string | null;
  /** A dónde va "Volver" si se entró directo a esta pantalla. */
  back?: string;
  children?: ReactNode;
}

export function TopBar({ title, code = false, subtitle, back, children }: TopBarProps) {
  const navigate = useNavigate();
  const { state } = useLocation() as { state: { inside?: boolean } | null };
  return (
    <header className={back ? "top inner" : "top"}>
      {back && (
        <Link
          className="icon-btn"
          to={back}
          aria-label="Volver"
          onClick={(event) => {
            // Volver de verdad conserva la posición de la lista.
            if (!state?.inside || event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            void navigate(-1);
          }}
        >
          <Icon name="back" />
        </Link>
      )}
      <div className="heading">
        <h1 tabIndex={-1} className={code ? "code" : undefined}>
          {title}
        </h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </header>
  );
}
