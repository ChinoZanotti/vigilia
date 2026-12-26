import { NavLink } from "react-router";
import { Icon } from "./Icon.tsx";

// Ajustes se suma en la parte 2 de la fase 8 y Tripulación, cuando exista.
const items = [
  { to: "/", icon: "planet", label: "Planetas" },
  { to: "/sistemas", icon: "system", label: "Sistemas" },
] as const;

export function BottomNav() {
  return (
    <nav className="nav" aria-label="Principal">
      {items.map(({ to, icon, label }) => (
        <NavLink key={to} to={to} end>
          <Icon name={icon} />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
