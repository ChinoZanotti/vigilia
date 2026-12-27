import type { Campaign } from "@vigilia/shared/api";
import { LIMITS } from "@vigilia/shared/limits";
import { useState } from "react";
import { CampaignNameSheet } from "./CampaignNameSheet.tsx";
import { Icon } from "./Icon.tsx";
import { Sheet } from "./Sheet.tsx";

interface CampaignSelectorProps {
  /** null mientras no se conocen. */
  campaigns: readonly Campaign[] | null;
  active: Campaign | null;
  /** No se pudieron cargar. */
  failed: boolean;
  onSelect: (id: string) => void;
  onCreate: (name: string) => Promise<void>;
}

export const noCampaign = (failed: boolean) => (failed ? "Campaña sin cargar" : "Cargando campaña…");

/** Campaña activa, siempre visible arriba. Renombrar y borrar están en Ajustes, lejos del toque apurado. */
export function CampaignSelector({ campaigns, active, failed, onSelect, onCreate }: CampaignSelectorProps) {
  const [open, setOpen] = useState<"list" | "create" | null>(null);
  const label = active?.name ?? noCampaign(failed);
  const close = () => setOpen(null);
  return (
    <>
      <button
        type="button"
        className="campaign"
        aria-haspopup="dialog"
        aria-label={active ? `Campaña activa: ${label}. Cambiar` : label}
        disabled={!active}
        onClick={() => setOpen("list")}
      >
        <span>{label}</span>
        <Icon name="down" size={18} />
      </button>
      {open === "list" && (
        <Sheet title="Tus campañas" cancelLabel="Cerrar" onCancel={close}>
          <ul className="options">
            {campaigns?.map(({ id, name }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-current={id === active?.id ? "true" : undefined}
                  onClick={() => {
                    if (id !== active?.id) onSelect(id);
                    close();
                  }}
                >
                  <i aria-hidden="true" />
                  <span>{name}</span>
                </button>
              </li>
            ))}
          </ul>
          {campaigns && campaigns.length >= LIMITS.campaigns ? (
            <p className="hint">Llegaste al máximo de {LIMITS.campaigns} campañas.</p>
          ) : (
            <button type="button" className="btn full" onClick={() => setOpen("create")}>
              <Icon name="plus" size={18} />
              Nueva campaña
            </button>
          )}
        </Sheet>
      )}
      {open === "create" && (
        <CampaignNameSheet
          title="Nueva campaña"
          confirmLabel="Crear"
          busyLabel="Creando…"
          onSave={onCreate}
          onDone={close}
          onCancel={() => setOpen("list")}
        />
      )}
    </>
  );
}
