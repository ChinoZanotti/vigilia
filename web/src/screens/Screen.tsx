import { useEffect, type ReactNode } from "react";
import { useShell } from "../app/Shell.tsx";
import { CampaignSelector } from "../components/CampaignSelector.tsx";
import { Notice } from "../components/Notice.tsx";
import { TopBar } from "../components/TopBar.tsx";

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title === "Vigilia" ? title : `${title} · Vigilia`;
  }, [title]);
}

interface ScreenProps {
  title: string;
  /** Sin selector de campaña arriba: la pantalla ya las muestra. */
  plain?: boolean;
  children: ReactNode;
}

/** Pantalla con sesión: encabezado con la campaña, un aviso si hace falta y el contenido. */
export function Screen({ title, plain = false, children }: ScreenProps) {
  const { registry, selectCampaign, campaignActions } = useShell();
  useTitle(title);
  const { notice } = registry;
  return (
    <>
      <TopBar title={title}>
        {!plain && (
          <CampaignSelector
            campaigns={registry.campaigns}
            active={registry.campaign}
            onSelect={selectCampaign}
            onCreate={campaignActions.create}
          />
        )}
      </TopBar>
      <main className="page">
        <Notice
          kind={notice?.kind ?? null}
          text={notice?.text}
          onAction={registry.onNotice}
        />
        {children}
      </main>
    </>
  );
}
