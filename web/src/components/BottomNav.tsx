import { Link, useLocation } from "react-router";
import { Icon } from "./Icon.tsx";

// Tripulación se suma cuando exista.
const items = [
  { to: "/", icon: "planet", label: "Planetas" },
  { to: "/sistemas", icon: "system", label: "Sistemas" },
  { to: "/ajustes", icon: "settings", label: "Ajustes" },
] as const;

export function BottomNav() {
  const { pathname } = useLocation();
  // Un lugar se abre desde Planetas: se marca, aunque no sea la página abierta.
  const current = (to: string) => (pathname === to ? "page" : to === "/" && pathname.startsWith("/lugares/") ? "true" : undefined);
  return (
    <nav className="nav" aria-label="Principal">
      {items.map(({ to, icon, label }) => (
        <Link key={to} to={to} aria-current={current(to)}>
          <Icon name={icon} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
