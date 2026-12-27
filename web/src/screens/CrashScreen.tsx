import { EmptyState } from "../components/EmptyState.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { useTitle } from "./Screen.tsx";

/** Una falla de la app, no de un pedido. Las notas sin guardar siguen en el teléfono y salen al volver a abrir. */
export function CrashScreen() {
  useTitle("Algo salió mal");
  return (
    <>
      <TopBar title="Vigilia" />
      <main className="page">
        <div role="alert">
          <EmptyState title="Algo salió mal" actionLabel="Recargar" onAction={() => location.reload()} />
        </div>
      </main>
    </>
  );
}
