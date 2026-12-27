import { abilities } from "@vigilia/shared";
import { useState } from "react";
import { useShell } from "../app/Shell.tsx";
import { EmptyState } from "../components/EmptyState.tsx";
import { Icon } from "../components/Icon.tsx";
import { RecruitCard } from "../components/RecruitCard.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { AbilityList } from "../crew/AbilityList.tsx";
import { countBySection } from "../crew/members.ts";
import { MemberSheet } from "../crew/MemberSheet.tsx";
import { abilityName } from "../crew/text.ts";
import { Screen } from "./Screen.tsx";

type Open = { sheet: "pick" } | { sheet: "recruit"; abilityId: string } | null;

/** Compara las Habilidades que salieron. Muestra datos y no recomienda. */
export function RecruitsScreen() {
  const { registry, crewRegistry, recruits, setRecruits } = useShell();
  const { crew, priorities, blocked } = crewRegistry;
  // Se entra para elegir: si no hay nada elegido, se ahorra un toque.
  const [open, setOpen] = useState<Open>(() => (recruits.length === 0 ? { sheet: "pick" } : null));
  const close = () => setOpen(null);
  const shown = abilities.filter(({ id }) => recruits.includes(id));
  return (
    <Screen title="Salieron Reclutas" header={<TopBar title="Salieron Reclutas" subtitle={registry.campaign?.name ?? null} back="/tripulacion" />}>
      {shown.length === 0 ? (
        <EmptyState
          icon="crew"
          title="¿Qué Habilidades salieron?"
          text="Elegí las de las cartas que tenés en la mesa."
          actionLabel="Elegir Habilidades"
          onAction={() => setOpen({ sheet: "pick" })}
        />
      ) : (
        <>
          <ul className="list recruits">
            {shown.map(({ id, name, charges }) => (
              <RecruitCard
                key={id}
                name={name}
                charges={charges}
                priority={priorities ? priorities.get(id) : null}
                counts={countBySection(crew, id)}
                disabled={blocked !== null || !crew}
                onAdd={() => setOpen({ sheet: "recruit", abilityId: id })}
              />
            ))}
          </ul>
          <button type="button" className="btn full" aria-haspopup="dialog" onClick={() => setOpen({ sheet: "pick" })}>
            <Icon name="edit" size={18} />
            Cambiar cartas
          </button>
        </>
      )}

      {open?.sheet === "pick" && (
        <PickSheet
          initial={recruits}
          onDone={(ids) => {
            setRecruits(ids);
            close();
          }}
          onCancel={close}
        />
      )}
      {open?.sheet === "recruit" && (
        <MemberSheet
          title={`Reclutar: ${abilityName(open.abilityId)}`}
          confirmLabel="Reclutar"
          recruit
          blocked={blocked}
          onSave={(data) => crewRegistry.add({ ...data, abilityId: open.abilityId }, true)}
          onClose={close}
        />
      )}
    </Screen>
  );
}

function PickSheet({ initial, onDone, onCancel }: { initial: readonly string[]; onDone: (ids: string[]) => void; onCancel: () => void }) {
  const [picked, setPicked] = useState<readonly string[]>(initial);
  return (
    <Sheet
      title="¿Qué Habilidades salieron?"
      text="Marcá las de las cartas que tenés en la mesa."
      stickyActions
      confirm={{
        label: picked.length > 0 ? `Comparar (${picked.length})` : "Comparar",
        busyLabel: "Comparar",
        disabled: picked.length === 0,
        run: () => onDone([...picked]),
      }}
      onCancel={onCancel}
    >
      <AbilityList selected={picked} onPick={(id) => setPicked(picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id])} />
    </Sheet>
  );
}
