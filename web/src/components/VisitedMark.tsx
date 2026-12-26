import { Icon } from "./Icon.tsx";

// Solo muestra el estado. En la parte 2 de la fase 8 pasa a ser el botón VisitedToggle del sistema de diseño.
export function VisitedMark({ visited }: { visited: boolean | null }) {
  const label = visited === null ? "Estado sin cargar" : visited ? "Visitado" : "No visitado";
  return (
    <span className="check" data-state={visited === null ? "unknown" : visited ? "visited" : "pending"}>
      {visited && <Icon name="check" />}
      <span className="sr-only">{label}</span>
    </span>
  );
}
