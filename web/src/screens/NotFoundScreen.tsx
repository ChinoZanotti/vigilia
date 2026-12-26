import { EmptyState } from "../components/EmptyState.tsx";
import { TopBar } from "../components/TopBar.tsx";
import { useTitle } from "./Screen.tsx";

export function NotFoundScreen() {
  useTitle("No encontrado");
  return (
    <>
      <TopBar title="No encontrado" />
      <main className="page">
        <EmptyState title="Esta página no existe" actionLabel="Ir a Planetas" actionTo="/" />
      </main>
    </>
  );
}
