import { useCallback, useEffect, useState } from "react";
import { Navigate, Outlet, useMatch, useOutletContext } from "react-router";
import { request } from "../api/client.ts";
import { isVisited, NO_FILTERS, type Filters } from "../catalog/filter.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { Toast, type ToastMessage } from "../components/Toast.tsx";
import { useCrew, type CrewRegistry } from "../crew/useCrew.ts";
import { setActiveId } from "../registry/active.ts";
import { useCampaignActions } from "../registry/useCampaignActions.ts";
import { useRegistry, type Notify, type Registry } from "../registry/useRegistry.ts";
import { onHintCleared, readHint, writeHint } from "../session/hint.ts";
import { useLeave } from "../session/useLeave.ts";

interface ShellContext {
  registry: Registry;
  crewRegistry: CrewRegistry;
  /** Habilidades de las cartas que salieron. Viven mientras la app esté abierta. */
  recruits: readonly string[];
  setRecruits: (ids: readonly string[]) => void;
  notify: Notify;
  /** Viven acá para que se conserven al cambiar de pantalla. */
  filters: Filters;
  setFilters: (filters: Filters) => void;
  selectCampaign: (id: string) => void;
  toggleVisited: (placeId: string) => void;
  campaignActions: ReturnType<typeof useCampaignActions>;
  signOut: () => void;
  /** Se está cerrando la sesión. */
  leaving: boolean;
}

export const useShell = () => useOutletContext<ShellContext>();

/** Dentro del marco y no aparte: si no, abrirla desmontaría el registro y se olvidarían filtros y marcas sin guardar. */
export const PUBLIC_PATH = "/privacidad";

/** Marco de las pantallas con sesión. Quien nunca entró en este teléfono va directo a Acceso, salvo que venga a leer Privacidad. */
export function Shell() {
  const [hint] = useState(readHint);
  const reading = useMatch(PUBLIC_PATH) !== null;
  const [startedReading] = useState(reading);
  // Con el ingreso a medias tampoco hay sesión todavía.
  if (hint === "yes" || (hint && !startedReading)) return <SignedIn returning={hint === "yes"} />;
  return reading ? <Outlet /> : <Navigate to="/acceso" replace />;
}

function SignedIn({ returning }: { returning: boolean }) {
  const [toast, setToast] = useState<(ToastMessage & { key: number }) | null>(null);
  const notify = useCallback<Notify>((message) => setToast((last) => ({ ...message, key: (last?.key ?? 0) + 1 })), []);
  const closeToast = useCallback(() => setToast(null), []);
  const registry = useRegistry({ notify, returning });
  const crewRegistry = useCrew(registry, notify);
  const inCrew = useMatch("/tripulacion/*") !== null;
  const [recruits, setRecruits] = useState<readonly string[]>([]);
  const campaignActions = useCampaignActions(notify, (id) => registry.discardNotes([id]));
  const leaveAccount = useLeave();
  const [leaving, setLeaving] = useState(false);
  /** Notas que se perderían al salir. */
  const [losing, setLosing] = useState(0);
  const { stopNotes } = registry;
  // Otra pestaña salió de la cuenta: recargar vacía lo que quedó en memoria.
  useEffect(
    () =>
      onHintCleared(() => {
        stopNotes();
        location.replace("/acceso");
      }),
    [stopNotes],
  );
  const [filters, setFilters] = useState(NO_FILTERS);
  // Lo recién marcado es de una campaña: al pasar a otra, por el camino que sea, deja de contar.
  const campaignId = registry.campaign?.id;
  const [keptFor, setKeptFor] = useState(campaignId);
  if (keptFor !== campaignId) {
    setKeptFor(campaignId);
    // Al abrir la app, la campaña recién se conoce: no es un cambio.
    if (keptFor) setRecruits([]);
    setFilters({ ...filters, kept: NO_FILTERS.kept });
  }
  const known = registry.campaign !== null;
  useEffect(() => {
    if (known) writeHint("yes");
  }, [known]);
  // Volvió de Google sin terminar de entrar: no es una sesión vencida.
  if (registry.signedOut && !returning && !known) return <Navigate to="/acceso" replace />;
  const leave = () => {
    closeToast();
    setLosing(0);
    setLeaving(true);
    leaveAccount(
      () => request("/api/auth/logout", { method: "POST" }),
      () => registry.discardNotes(),
    ).catch(() => {
      setLeaving(false);
      notify({ text: "No pudimos cerrar la sesión. Probá de nuevo." });
    });
  };
  // En Tripulación, lo que falló ahí importa más que una nota sin guardar.
  const crewFirst = crewRegistry.notice !== null && (!registry.notice || (inCrew && registry.notice.kind === "error"));
  const context: ShellContext = {
    // Mientras sale no se marca: ese guardado llegaría sin sesión.
    registry: {
      ...registry,
      canSave: registry.canSave && !leaving,
      ...(crewFirst && { notice: crewRegistry.notice, onNotice: crewRegistry.onNotice }),
      ...(inCrew && registry.notice?.kind === "offline" && { notice: { kind: "offline", text: "Sin conexión. No podés guardar cambios hasta que vuelva." } }),
      settle: async () => {
        await Promise.all([registry.settle(), crewRegistry.settle()]);
      },
    },
    crewRegistry: leaving ? { ...crewRegistry, blocked: "Se está cerrando la sesión." } : crewRegistry,
    recruits,
    setRecruits,
    notify,
    filters,
    setFilters,
    campaignActions,
    leaving,
    signOut: () => {
      if (registry.saving || crewRegistry.saving) {
        notify({ text: "Todavía se están guardando cambios. Probá en un momento." });
        registry.syncNotes();
        return;
      }
      const unsaved = registry.unsavedNotes();
      if (unsaved > 0) setLosing(unsaved);
      else leave();
    },
    toggleVisited: (placeId) => {
      if (!registry.records) return;
      setFilters({ ...filters, kept: new Set([...filters.kept, placeId]) });
      registry.mark(placeId, !isVisited(registry.records, placeId));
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
      {losing > 0 && (
        <Sheet
          title={losing === 1 ? "Tenés una nota sin guardar" : `Tenés ${losing} notas sin guardar`}
          text={losing === 1 ? "Si salís, ese texto se pierde." : "Si salís, esos textos se pierden."}
          cancelLabel="Quedarme"
          danger
          confirm={{ label: losing === 1 ? "Salir y perderla" : "Salir y perderlas", busyLabel: "Saliendo…", run: leave }}
          onCancel={() => setLosing(0)}
        />
      )}
    </>
  );
}
