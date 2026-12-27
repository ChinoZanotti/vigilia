import type { Section } from "@vigilia/shared";
import type { CrewMember } from "@vigilia/shared/api";
import { useState } from "react";
import { Icon } from "../components/Icon.tsx";
import { SectionPicker } from "../components/SectionPicker.tsx";
import { SegmentedControl } from "../components/SegmentedControl.tsx";
import { Sheet } from "../components/Sheet.tsx";

const RANKS = ([1, 2, 3] as const).map((id) => ({ id, label: String(id) }));

interface MemberSheetProps {
  title: string;
  confirmLabel: string;
  /** Al cambiar uno que ya está. */
  initial?: CrewMember;
  /** Salió de una carta: entra siempre en Escalafón 1 y no se pregunta. */
  recruit?: boolean;
  /** Por qué no se puede guardar ahora. */
  blocked: string | null;
  onSave: (data: Pick<CrewMember, "section" | "rank">) => void;
  onRemove?: () => void;
  onClose: () => void;
}

/** Sección y Escalafón de un tripulante. Sirve para reclutar, agregar y cambiar. */
export function MemberSheet({ title, confirmLabel, initial, recruit = false, blocked, onSave, onRemove, onClose }: MemberSheetProps) {
  const [section, setSection] = useState<Section | undefined>(initial?.section);
  const [rank, setRank] = useState<CrewMember["rank"]>(initial?.rank ?? 1);
  return (
    <Sheet
      title={title}
      error={blocked}
      confirm={{
        label: confirmLabel,
        busyLabel: confirmLabel,
        disabled: !section || blocked !== null,
        run: () => {
          if (!section) return;
          onSave({ section, rank });
          onClose();
        },
      }}
      extra={
        onRemove && (
          <button
            type="button"
            className="btn danger full"
            disabled={blocked !== null}
            onClick={() => {
              onRemove();
              onClose();
            }}
          >
            <Icon name="trash" size={18} />
            Quitar de la tripulación
          </button>
        )
      }
      onCancel={onClose}
    >
      <SectionPicker value={section} onChange={setSection} />
      {!recruit && (
        <div className="labeled">
          <span aria-hidden="true">Escalafón</span>
          <SegmentedControl label="Escalafón" options={RANKS} value={rank} onChange={setRank} />
        </div>
      )}
    </Sheet>
  );
}
