import { useState } from "react";
import { Icon, Spinner } from "../components/Icon.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { TextField } from "../components/TextField.tsx";
import { sameName } from "../registry/names.ts";
import type { ExportResult } from "./useAccount.ts";

const WORD = "borrar";

interface DeleteAccountSheetProps {
  /** null si no se cargaron. */
  campaigns: number | null;
  /** Hay notas que solo están en este teléfono. */
  unsaved: boolean;
  exporting: boolean;
  /** La espera ya es larga. */
  slow: boolean;
  exported: ExportResult | null;
  exportError: string | null;
  onExport: () => void;
  onDelete: () => Promise<void>;
  onCancel: () => void;
}

export function DeleteAccountSheet(props: DeleteAccountSheetProps) {
  const { campaigns, unsaved, exporting, slow, exported, exportError, onExport, onDelete, onCancel } = props;
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const what = campaigns === 1 ? "Se borra tu campaña" : `Se borran tus ${campaigns ?? ""} campañas`.replace("  ", " ");
  return (
    <Sheet
      title="Borrar mi cuenta"
      text={`${what}, con lo que visitaste, tu tripulación, tus prioridades y tus notas${unsaved ? ", también las que no se guardaron" : ""}, y se cierra la sesión en todos tus dispositivos. No se puede deshacer.`}
      danger
      busy={busy}
      error={error ?? exportError}
      confirm={{
        label: "Borrar cuenta",
        busyLabel: "Borrando…",
        disabled: exporting || !sameName(typed, WORD),
        run: () => {
          setBusy(true);
          setError(null);
          // Si sale bien, se pasa a Acceso y la hoja desaparece.
          onDelete().catch((failure: unknown) => {
            setBusy(false);
            setError(failure instanceof Error ? failure.message : "No se pudo borrar. Probá de nuevo.");
          });
        },
      }}
      onCancel={onCancel}
    >
      <button
        type="button"
        className="btn full"
        aria-disabled={exporting || busy || undefined}
        onClick={() => {
          if (exporting || busy) return;
          setError(null);
          onExport();
        }}
      >
        {exporting ? <Spinner size={18} /> : <Icon name="export" size={18} />}
        {exporting ? "Preparando el archivo…" : "Exportar antes"}
      </button>
      <div role="status" className="result">
        {slow && <p className="hint">El servidor está despertando, puede tardar un minuto.</p>}
        {exported && (
          <p className="hint">
            {exported.incomplete && <Icon name="warning" size={18} />}
            {exported.text}
          </p>
        )}
      </div>
      <TextField label={`Escribí «${WORD}» para confirmar`} value={typed} onChange={setTyped} />
    </Sheet>
  );
}
