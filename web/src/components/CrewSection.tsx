import type { Section } from "@vigilia/shared";
import type { ReactNode } from "react";
import { SECTION_NAMES } from "../crew/text.ts";
import { SectionIcon } from "./SectionIcon.tsx";
import { Unknown } from "./Unknown.tsx";

/** Grupo de tripulantes de una Sección. Las cuatro se ven siempre, también vacías. */
export function CrewSection({ section, count, children }: { section: Section; /** null: todavía no se sabe. */ count: number | null; children?: ReactNode }) {
  return (
    <section>
      <div className="group crew">
        <SectionIcon section={section} size={24} />
        <div className="name">
          <h2 tabIndex={-1}>{SECTION_NAMES[section]}</h2>
        </div>
        <p className="meta">{count === null ? <Unknown /> : count === 0 ? "Sin tripulantes" : count === 1 ? "1 tripulante" : `${count} tripulantes`}</p>
      </div>
      {children}
    </section>
  );
}
