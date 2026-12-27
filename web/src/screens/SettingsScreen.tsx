import type { Campaign } from "@vigilia/shared/api";
import { LIMITS } from "@vigilia/shared/limits";
import { useEffect, useRef, useState } from "react";
import { DeleteAccountSheet } from "../account/DeleteAccountSheet.tsx";
import { useAccount, type ExportResult } from "../account/useAccount.ts";
import { useSlow } from "../api/status.ts";
import { useShell } from "../app/Shell.tsx";
import { CampaignNameSheet } from "../components/CampaignNameSheet.tsx";
import { Icon } from "../components/Icon.tsx";
import { IconButton, SettingAction, SettingLink, SettingRow } from "../components/SettingRow.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { TextField } from "../components/TextField.tsx";
import { TOTAL_PLACES } from "../catalog/filter.ts";
import { sameName } from "../registry/names.ts";
import { Screen } from "./Screen.tsx";

type Open = { sheet: "create" | "account" } | { sheet: "rename" | "remove"; campaign: Campaign } | null;

export function SettingsScreen() {
  const { registry, campaignActions, notify, signOut, leaving } = useShell();
  const { campaigns, campaign: active } = registry;
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const { exportData, startDelete, deleteAccount } = useAccount(registry);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const slow = useSlow(exporting);
  // El resultado va donde se esté mirando: en la hoja, que tapa los avisos, o en un aviso si ya se cerró.
  const inSheet = useRef(false);
  const deleting = open?.sheet === "account";
  useEffect(() => {
    inSheet.current = deleting;
    return () => {
      inSheet.current = false;
    };
  }, [deleting]);
  const exportNow = () => {
    setExporting(true);
    setExported(null);
    setExportError(null);
    exportData()
      .then(
        (result) => (inSheet.current ? setExported(result) : notify({ text: result.text })),
        (error: unknown) => {
          const text = error instanceof Error ? error.message : "No se pudo exportar. Probá de nuevo.";
          if (inSheet.current) setExportError(text);
          else notify({ text });
        },
      )
      .finally(() => setExporting(false));
  };
  const askDelete = () => {
    startDelete();
    setExported(null);
    setExportError(null);
    setOpen({ sheet: "account" });
  };
  return (
    <Screen title="Ajustes" plain>
      <h2 className="section">Campañas</h2>
      {campaigns ? (
        <>
          <ul className="list">
            {campaigns.map((campaign) => (
              <SettingRow
                key={campaign.id}
                label={campaign.name}
                detail={`${campaign.visited} de ${TOTAL_PLACES} visitados${campaign.id === active?.id ? " · activa" : ""}`}
              >
                <IconButton
                  icon="edit"
                  label={`Cambiar nombre de ${campaign.name}`}
                  onClick={() => setOpen({ sheet: "rename", campaign })}
                />
                {campaigns.length > 1 && (
                  <IconButton icon="trash" label={`Borrar ${campaign.name}`} onClick={() => setOpen({ sheet: "remove", campaign })} />
                )}
              </SettingRow>
            ))}
          </ul>
          {campaigns.length === 1 && <p className="hint">Para empezar de cero, creá otra campaña. Después vas a poder borrar esta.</p>}
          {campaigns.length >= LIMITS.campaigns ? (
            <p className="hint">Llegaste al máximo de {LIMITS.campaigns} campañas.</p>
          ) : (
            <button type="button" className="btn full" aria-haspopup="dialog" onClick={() => setOpen({ sheet: "create" })}>
              <Icon name="plus" size={18} />
              Nueva campaña
            </button>
          )}
        </>
      ) : (
        <p className="hint">Todavía no se cargaron.</p>
      )}

      <h2 className="section">Tus datos</h2>
      <ul className="list">
        <SettingAction
          icon="export"
          label={slow ? "Preparando… puede tardar un minuto" : exporting ? "Preparando el archivo…" : "Exportar mis datos"}
          busy={exporting}
          onClick={exportNow}
        />
        <SettingAction
          icon="logout"
          label={leaving ? "Cerrando sesión…" : "Cerrar sesión"}
          busy={leaving}
          onClick={signOut}
        />
        <SettingAction icon="trash" label="Borrar mi cuenta" danger dialog busy={leaving} onClick={askDelete} />
      </ul>

      <h2 className="section">Acerca de</h2>
      <ul className="list">
        <SettingLink label="Privacidad" to="/privacidad" />
      </ul>
      <p className="hint">App no oficial. No afiliada a Awaken Realms</p>

      {open?.sheet === "create" && (
        <CampaignNameSheet
          title="Nueva campaña"
          confirmLabel="Crear"
          busyLabel="Creando…"
          onSave={campaignActions.create}
          onDone={close}
          onCancel={close}
        />
      )}
      {open?.sheet === "rename" && (
        <CampaignNameSheet
          title="Cambiar nombre"
          initial={open.campaign.name}
          confirmLabel="Guardar"
          busyLabel="Guardando…"
          onSave={(name) => campaignActions.rename(open.campaign.id, name)}
          onDone={close}
          onCancel={close}
        />
      )}
      {deleting && (
        <DeleteAccountSheet
          campaigns={campaigns?.length ?? null}
          unsaved={registry.unsavedNotes() > 0}
          exporting={exporting}
          slow={slow}
          exported={exported}
          exportError={exportError}
          onExport={exportNow}
          onDelete={deleteAccount}
          onCancel={close}
        />
      )}
      {open?.sheet === "remove" && (
        <RemoveSheet campaign={open.campaign} active={open.campaign.id === active?.id} onRemove={() => campaignActions.remove(open.campaign)} onClose={close} />
      )}
    </Screen>
  );
}

interface RemoveSheetProps {
  campaign: Campaign;
  active: boolean;
  onRemove: () => Promise<void>;
  onClose: () => void;
}

/** Los nombres se pueden repetir: el avance y la fecha dicen cuál es. */
const identify = ({ visited, createdAt }: Campaign, active: boolean) =>
  `${active ? "Es la activa. " : ""}Tiene ${visited} de ${TOTAL_PLACES} visitados y es del ${new Date(createdAt).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" })}.`;

function RemoveSheet({ campaign, active, onRemove, onClose }: RemoveSheetProps) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet
      title={`Borrar «${campaign.name}»`}
      text={`${identify(campaign, active)} Se borran sus lugares visitados, su tripulación y sus notas. No se puede deshacer.`}
      danger
      busy={busy}
      error={error}
      confirm={{
        label: "Borrar campaña",
        busyLabel: "Borrando…",
        disabled: !sameName(typed, campaign.name),
        run: () => {
          setBusy(true);
          setError(null);
          onRemove().then(onClose, (failure: unknown) => {
            setBusy(false);
            setError(failure instanceof Error ? failure.message : "No se pudo borrar. Probá de nuevo.");
          });
        },
      }}
      onCancel={onClose}
    >
      <TextField label={`Escribí «${campaign.name}» para confirmar`} value={typed} onChange={setTyped} />
    </Sheet>
  );
}
