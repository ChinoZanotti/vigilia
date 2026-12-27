import { SECTIONS } from "@vigilia/shared";
import { SECTION_NAMES, type Counts } from "../crew/text.ts";
import { SectionIcon } from "./SectionIcon.tsx";

/** Siempre las cuatro y en el mismo orden. Solo cuenta: nunca dice «falta» ni «sobra». */
export function SectionCounts({ counts, label }: { counts: Counts; label: string }) {
  return (
    <dl className="counts" aria-label={label}>
      {SECTIONS.map((section) => {
        const count = counts && (counts[section] ?? 0);
        return (
          <div key={section} className={count ? "has" : undefined}>
            <dt>
              <SectionIcon section={section} size={18} />
              {SECTION_NAMES[section]}
            </dt>
            <dd>
              {count ?? (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">Cargando</span>
                </>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
