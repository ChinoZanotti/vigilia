import { useCallback, useEffect, useState } from "react";
import { Navigate, Outlet, useOutletContext } from "react-router";
import { NO_FILTERS, type Filters } from "../catalog/filter.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { Toast, type ToastMessage } from "../components/Toast.tsx";
import { setActiveId } from "../registry/active.ts";
import { useCampaignActions } from "../registry/useCampaignActions.ts";
import { useRegistry, type Notify, type Registry } from "../registry/useRegistry.ts";
import { onHintCleared, readHint, writeHint } from "../session/hint.ts";
import { useSignOut } from "../session/useSignOut.ts";

interface ShellContext {
  registry: Registry;
  /** Viven acá para que se conserven al cambiar de pantalla. */
  filters: Filters;
  setFilters: (filters: Filters) => void;
  selectCampaign: (id: string) => void;
  campaignActions: ReturnType<typeof useCampaignActions>;
  signOut: () => void;
  /** Se está cerrando la sesión. */
  leaving: boolean;
}

export const useShell = () => useOutletContext<ShellContext>();

/** Marco de las pantallas con sesión. Quien nunca entró en este teléfono va directo a Acceso. */
export function Shell() {
  const [hint] = useState(readHint);
  return hint ? <SignedIn returning={hint === "yes"} /> : <Navigate to="/acceso" replace />;
}

function SignedIn({ returning }: { returning: boolean }) {
  const [toast, setToast] = useState<(ToastMessage & { key: number }) | null>(null);
  const notify = useCallback<Notify>((message) => setToast((last) => ({ ...message, key: (last?.key ?? 0) + 1 })), []);
  const closeToast = useCallback(() => setToast(null), []);
  const registry = useRegistry({ notify, returning });
  const campaignActions = useCampaignActions(notify);
  const closeSession = useSignOut();
  const [leaving, setLeaving] = useState(false);
  // Otra pestaña salió de la cuenta: recargar vacía lo que quedó en memoria.
  useEffect(() => onHintCleared(() => location.replace("/acceso")), []);
  const [filters, setFilters] = useState(NO_FILTERS);
  // Lo recién marcado es de una campaña: al pasar a otra, por el camino que sea, deja de contar.
  const campaignId = registry.campaign?.id;
  const [keptFor, setKeptFor] = useState(campaignId);
  if (keptFor !== campaignId) {
    setKeptFor(campaignId);
    setFilters({ ...filters, kept: NO_FILTERS.kept });
  }
  const known = registry.campaign !== null;
  useEffect(() => {
    if (known) writeHint("yes");
  }, [known]);
  // Volvió de Google sin terminar de entrar: no es una sesión vencida.
  if (registry.signedOut && !returning && !known) return <Navigate to="/acceso" replace />;
  const context: ShellContext = {
    // Mientras sale no se marca: ese guardado llegaría sin sesión.
    registry: { ...registry, canSave: registry.canSave && !leaving },
    filters,
    setFilters,
    campaignActions,
    leaving,
    signOut: () => {
      if (registry.saving) {
        notify({ text: "Todavía se están guardando cambios. Probá en un momento." });
        return;
      }
      closeToast();
      setLeaving(true);
      closeSession().catch(() => {
        setLeaving(false);
        notify({ text: "No pudimos cerrar la sesión. Probá de nuevo." });
      });
    },
    selectCampaign: (id) => {
      setActiveId(id);
      closeToast();
    },
  };
  return (
    <>
      <Outlet context={context} />
      <Toast message={toast} onClose={closeToast} />
      <BottomNav />
    </>
  );
}
