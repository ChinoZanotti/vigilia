import { SECTIONS } from "@vigilia/shared";
import type { CrewMember } from "@vigilia/shared/api";
import { useState } from "react";
import { Link } from "react-router";
import { useShell } from "../app/Shell.tsx";
import { CrewCard } from "../components/CrewCard.tsx";
import { CrewSection } from "../components/CrewSection.tsx";
import { EmptyState } from "../components/EmptyState.tsx";
import { Icon } from "../components/Icon.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { AbilityList } from "../crew/AbilityList.tsx";
import { MemberSheet } from "../crew/MemberSheet.tsx";
import { abilityName } from "../crew/text.ts";
import { Screen } from "./Screen.tsx";

type Open = { sheet: "pick" } | { sheet: "add"; abilityId: string } | { sheet: "edit"; member: CrewMember } | null;

export function CrewScreen() {
  const { crewRegistry } = useShell();
  const { crew, blocked } = crewRegistry;
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  return (
    <Screen title="Tripulación">
      <Link className="btn primary full" to="/tripulacion/reclutas" state={{ inside: true }}>
        <Icon name="crew" size={18} />
        Salieron Reclutas
      </Link>
      <div className="pair">
        <Link className="btn full" to="/tripulacion/habilidades" state={{ inside: true }}>
          <Icon name="discovery" size={18} />
          Habilidades
        </Link>
        <button type="button" className="btn full" aria-haspopup="dialog" disabled={blocked !== null || !crew} onClick={() => setOpen({ sheet: "pick" })}>
          <Icon name="plus" size={18} />
          Agregar
        </button>
      </div>
      {crew?.length === 0 ? (
        <EmptyState icon="crew" title="Todavía no cargaste tripulantes" text="Agregá tu tripulación actual o empezá cuando salgan Reclutas." />
      ) : (
        <div>
          {SECTIONS.map((section) => {
            const members = crew?.filter((member) => member.section === section) ?? null;
            return (
              <CrewSection key={section} section={section} count={members?.length ?? null}>
                {members && members.length > 0 && (
                  <ul className="list">
                    {members.map((member) => (
                      <CrewCard key={member.id} name={abilityName(member.abilityId)} rank={member.rank} onOpen={() => setOpen({ sheet: "edit", member })} />
                    ))}
                  </ul>
                )}
              </CrewSection>
            );
          })}
        </div>
      )}

      {open?.sheet === "pick" && (
        <Sheet title="Agregar tripulante" text="Elegí su Habilidad." stickyActions onCancel={close}>
          <AbilityList onPick={(abilityId) => setOpen({ sheet: "add", abilityId })} />
        </Sheet>
      )}
      {open?.sheet === "add" && (
        <MemberSheet
          title={`Agregar: ${abilityName(open.abilityId)}`}
          confirmLabel="Agregar"
          blocked={blocked}
          onSave={(data) => crewRegistry.add({ ...data, abilityId: open.abilityId }, false)}
          onClose={close}
        />
      )}
      {open?.sheet === "edit" && (
        <MemberSheet
          title={abilityName(open.member.abilityId)}
          confirmLabel="Guardar"
          initial={open.member}
          blocked={blocked}
          onSave={(data) => crewRegistry.update(open.member, data)}
          onRemove={() => crewRegistry.remove(open.member)}
          onClose={close}
        />
      )}
    </Screen>
  );
}
