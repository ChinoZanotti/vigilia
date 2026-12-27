import { useLayoutEffect, useRef } from "react";
import { Link, useLocation } from "react-router";
import { Icon } from "./Icon.tsx";

const items = [
  { to: "/", icon: "planet", label: "Planetas" },
  { to: "/sistemas", icon: "system", label: "Sistemas" },
  { to: "/tripulacion", icon: "crew", label: "Tripulación" },
  { to: "/ajustes", icon: "settings", label: "Ajustes" },
] as const;

export function BottomNav() {
  const { pathname } = useLocation();
  const bar = useRef<HTMLElement>(null);
  // Con letra grande ocupa dos renglones: el aviso y el final de la página se corren (base.css).
  useLayoutEffect(() => {
    const element = bar.current;
    if (!element) return;
    const page = document.documentElement.style;
    const observer = new ResizeObserver(() => page.setProperty("--nav", `${element.offsetHeight}px`));
    observer.observe(element);
    return () => {
      observer.disconnect();
      page.removeProperty("--nav");
    };
  }, []);
  // Una pantalla interior marca la sección de la que cuelga, aunque no sea la página abierta.
  const inside = (to: string) => pathname.startsWith(to === "/" ? "/lugares/" : `${to}/`);
  const current = (to: string) => (pathname === to ? "page" : inside(to) ? "true" : undefined);
  return (
    <nav ref={bar} className="nav" aria-label="Principal">
      {items.map(({ to, icon, label }) => (
        <Link key={to} to={to} aria-current={current(to)}>
          <Icon name={icon} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
