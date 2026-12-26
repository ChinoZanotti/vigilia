import { LIMITS } from "@vigilia/shared/limits";
import { useState } from "react";
import { Sheet } from "./Sheet.tsx";
import { TextField } from "./TextField.tsx";

interface CampaignNameSheetProps {
  title: string;
  initial?: string;
  confirmLabel: string;
  busyLabel: string;
  /** Si se rechaza, el mensaje del error se muestra en la hoja. */
  onSave: (name: string) => Promise<void>;
  onDone: () => void;
  onCancel: () => void;
}

/** Crear una campaña o cambiarle el nombre. */
export function CampaignNameSheet({ title, initial = "", confirmLabel, busyLabel, onSave, onDone, onCancel }: CampaignNameSheetProps) {
  const [name, setName] = useState(initial);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = () => {
    const clean = name.trim();
    if (!clean) {
      setInvalid("Escribí un nombre.");
      return;
    }
    if (clean === initial) {
      onCancel();
      return;
    }
    setBusy(true);
    setError(null);
    onSave(clean).then(onDone, (failure: unknown) => {
      setBusy(false);
      setError(failure instanceof Error ? failure.message : "Algo salió mal. Probá de nuevo.");
    });
  };
  return (
    <Sheet title={title} confirm={{ label: confirmLabel, busyLabel, run: save }} busy={busy} error={error} onCancel={onCancel}>
      <TextField
        label="Nombre de la campaña"
        value={name}
        maxLength={LIMITS.campaignName}
        error={invalid}
        onChange={(value) => {
          setName(value);
          setInvalid(null);
          setError(null);
        }}
      />
    </Sheet>
  );
}
