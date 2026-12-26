import { useEffect, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useShell } from "../app/Shell.tsx";
import { Notice } from "../components/Notice.tsx";
import { TopBar } from "../components/TopBar.tsx";

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title === "Vigilia" ? title : `${title} · Vigilia`;
  }, [title]);
}

/** Pantalla con sesión: encabezado con la campaña, un aviso si hace falta y el contenido. */
export function Screen({ title, children }: { title: string; children: ReactNode }) {
  const { registry } = useShell();
  const navigate = useNavigate();
  useTitle(title);
  const { notice } = registry;
  return (
    <>
      <TopBar title={title}>
        <p className="campaign">{registry.campaign ? `Campaña: ${registry.campaign.name}` : "Cargando campaña…"}</p>
      </TopBar>
      <main className="page">
        <Notice
          kind={notice?.kind ?? null}
          text={notice?.text}
          onAction={notice?.kind === "expired" ? () => void navigate("/acceso") : registry.retry}
        />
        {children}
      </main>
    </>
  );
}
