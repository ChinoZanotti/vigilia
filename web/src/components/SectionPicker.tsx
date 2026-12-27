import { SECTIONS, type Section } from "@vigilia/shared";
import { SECTION_NAMES } from "../crew/text.ts";
import { Icon } from "./Icon.tsx";
import { SectionIcon } from "./SectionIcon.tsx";

/** La carta no trae la Sección: se decide al reclutar, así que empieza sin ninguna elegida. */
export function SectionPicker({ value, onChange }: { value: Section | undefined; onChange: (section: Section) => void }) {
  return (
    <div className="labeled">
      <span aria-hidden="true">Sección</span>
      <div className="sections" role="group" aria-label="Sección">
        {SECTIONS.map((section) => (
          <button key={section} type="button" aria-pressed={section === value} onClick={() => onChange(section)}>
            {section === value ? <Icon name="check" /> : <SectionIcon section={section} size={20} />}
            <span>{SECTION_NAMES[section]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
