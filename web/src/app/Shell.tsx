import { useEffect, useState } from "react";
import { Navigate, Outlet, useOutletContext } from "react-router";
import { NO_FILTERS, type Filters } from "../catalog/filter.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { useRegistry, type Registry } from "../registry/useRegistry.ts";
import { readHint, writeHint } from "../session/hint.ts";

interface ShellContext {
  registry: Registry;
  /** Viven acá para que se conserven al cambiar de pantalla. */
  filters: Filters;
  setFilters: (filters: Filters) => void;
}

export const useShell = () => useOutletContext<ShellContext>();

/** Marco de las pantallas con sesión. Quien nunca entró en este teléfono va directo a Acceso. */
export function Shell() {
  const [hint] = useState(readHint);
  return hint ? <SignedIn returning={hint === "yes"} /> : <Navigate to="/acceso" replace />;
}

function SignedIn({ returning }: { returning: boolean }) {
  const registry = useRegistry();
  const [filters, setFilters] = useState(NO_FILTERS);
  const known = registry.campaign !== null;
  useEffect(() => {
    if (known) writeHint("yes");
  }, [known]);
  // Volvió de Google sin terminar de entrar: no es una sesión vencida.
  if (registry.signedOut && !returning && !known) return <Navigate to="/acceso" replace />;
  return (
    <>
      <Outlet context={{ registry, filters, setFilters } satisfies ShellContext} />
      <BottomNav />
    </>
  );
}
