import { useState } from "react";
import { useParams } from "react-router";
import { useShell } from "../app/Shell.tsx";
import { isDone, isVisited } from "../catalog/filter.ts";
import { Badge } from "../components/Badge.tsx";
import { noCampaign } from "../components/CampaignSelector.tsx";
import { ConflictDialog } from "../components/ConflictDialog.tsx";
import { Icon } from "../components/Icon.tsx";
import { NotesField } from "../components/NotesField.tsx";
import { Switch } from "../components/Switch.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { findPlace, fullName } from "../registry/names.ts";
import { NotFoundScreen } from "./NotFoundScreen.tsx";
import { Screen } from "./Screen.tsx";

export function PlaceScreen() {
  const { placeId = "" } = useParams();
  const found = findPlace(placeId);
  return found ? <PlaceDetail key={placeId} {...found} /> : <NotFoundScreen />;
}

function PlaceDetail({ place, system }: NonNullable<ReturnType<typeof findPlace>>) {
  const { registry, toggleVisited, leaving } = useShell();
  const { records, campaign } = registry;
  const visited = records && isVisited(records, place.id);
  const note = registry.noteOf(place.id);
  // Se abre sola solo si ya había dos versiones al llegar: si aparece al escribir, interrumpiría.
  const [resolving, setResolving] = useState(note.status === "conflict");
  return (
    <Screen
      title={fullName(place)}
      header={<TopBar title={place.code} code subtitle={place.alias} back="/" />}
    >
      <p className="tags meta">
        {system.name} · Mapa, pág. {system.page}
        {place.landing && <Badge />}
      </p>
      <p className="meta">{campaign ? `Campaña: ${campaign.name}` : noCampaign(registry.loadFailed)}</p>
      <button
        type="button"
        id={`visitado-${place.id}`}
        className={visited ? "btn full visited" : "btn full primary"}
        aria-label={visited ? "Visitado. Quitar marca" : undefined}
        disabled={visited === null || !registry.canSave}
        onClick={() => toggleVisited(place.id)}
      >
        {visited && <Icon name="check" size={18} />}
        {visited === null
          ? registry.loadFailed
            ? "Estado no disponible"
            : "Cargando estado…"
          : visited
            ? "Visitado"
            : "Marcar como visitado"}
      </button>
      {visited && (
        <Switch
          id={`pendiente-${place.id}`}
          label="Nada pendiente"
          checked={isDone(records, place.id)}
          disabled={!registry.canSave}
          onChange={(done) => registry.markDone(place.id, done)}
        />
      )}
      <NotesField
        value={note.value}
        status={note.status}
        message={note.message}
        disabled={leaving}
        onChange={(text) => registry.editNote(place.id, text)}
        onBlur={() => registry.flushNote(place.id)}
        onRetry={!registry.canSave ? undefined : () => registry.retryNote(place.id)}
        onResolve={() => setResolving(true)}
      />
      {note.status === "conflict" && note.theirs && resolving && (
        <ConflictDialog
          mine={note.value}
          theirs={note.theirs.notes}
          onResolve={(choice) => {
            setResolving(false);
            registry.resolveNote(place.id, choice);
          }}
          onClose={() => setResolving(false)}
        />
      )}
    </Screen>
  );
}
