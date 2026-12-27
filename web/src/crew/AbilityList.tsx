import { abilities } from "@vigilia/shared";
import { useState } from "react";
import { AbilityOption } from "../components/AbilityOption.tsx";
import { SearchBar } from "../components/SearchBar.tsx";
import { searchAbilities } from "./search.ts";

interface AbilityListProps {
  /** Con esto se marcan varias; sin esto, un toque elige. */
  selected?: readonly string[];
  onPick: (abilityId: string) => void;
}

/** Las Habilidades en una hoja, con su buscador. Lo marcado sigue marcado aunque la búsqueda no lo muestre. */
export function AbilityList({ selected, onPick }: AbilityListProps) {
  const [text, setText] = useState("");
  const found = searchAbilities(abilities, text);
  return (
    <>
      <SearchBar inSheet label="Buscar Habilidad" placeholder="Buscar Habilidad" value={text} onChange={setText} />
      <ul className="list">
        {found.map(({ id, name }) => (
          <AbilityOption key={id} name={name} {...(selected && { selected: selected.includes(id) })} onToggle={() => onPick(id)} />
        ))}
      </ul>
      <p className="hint" role="status">
        {found.length === 0 && "No hay Habilidades que coincidan. "}¿No está la Habilidad? Puede faltar en la app.
      </p>
    </>
  );
}
