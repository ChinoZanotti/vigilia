import type { Section } from "@vigilia/shared";
import { Icon } from "./Icon.tsx";

/** Icono de la Sección con su color. Siempre va junto al nombre. */
export function SectionIcon({ section, size }: { section: Section; size: number }) {
  return (
    <span className="section-icon" data-section={section}>
      <Icon name={section} size={size} />
    </span>
  );
}
