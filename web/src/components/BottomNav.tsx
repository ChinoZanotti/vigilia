import { NavLink } from "react-router";
import { Icon } from "./Icon.tsx";

// Tripulación se suma cuando exista.
const items = [
  { to: "/", icon: "planet", label: "Planetas" },
  { to: "/sistemas", icon: "system", label: "Sistemas" },
  { to: "/ajustes", icon: "settings", label: "Ajustes" },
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
