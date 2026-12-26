import type { AccountExport, Campaign } from "@vigilia/shared/api";
import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { request, RequestFailure } from "../api/client.ts";
import { CAMPAIGNS, type Registry } from "../registry/useRegistry.ts";
import { useLeave } from "../session/useLeave.ts";
import { day, toCsv } from "./csv.ts";

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Algunos teléfonos preguntan antes de descargar: si se libera enseguida, el archivo sale vacío.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface ExportResult {
  text: string;
  /** Al archivo le faltan notas. */
  incomplete: boolean;
}

/** Cuánto vale una duda: pasado ese rato, la sesión pudo cerrarse por otro motivo. */
const DOUBT = 5 * 60_000;

/** Exportar y borrar la cuenta. Si algo falla, la promesa se rechaza con un texto para mostrar. */
export function useAccount(registry: Registry) {
  const client = useQueryClient();
  const leave = useLeave();
  /** Cuándo un borrado quedó sin respuesta: pudo haberse hecho. */
  const unsureAt = useRef<number | null>(null);
  /** Sigue abierta la hoja en la que pasó: con ella abierta no se puede cerrar la sesión desde acá. */
  const sameSheet = useRef(false);

  function explain(error: unknown, expired: string, fallback: string): Error {
    if (!(error instanceof RequestFailure)) return error instanceof Error ? error : new Error(fallback);
    if (error.code === "unauthenticated") {
      void client.invalidateQueries({ queryKey: CAMPAIGNS });
      return new Error(expired);
    }
    return new Error(error.code === "rate_limited" ? error.message : fallback);
  }
  const requireOnline = () => {
    if (!navigator.onLine) throw new Error("Sin conexión. Probá cuando vuelva.");
  };

  return {
    /** Devuelve qué decirle a quien lo pidió. */
    exportData: async (): Promise<ExportResult> => {
      requireOnline();
      await registry.settle();
      const data = await client
        .query({
          queryKey: ["export"],
          queryFn: ({ signal }) => request<AccountExport>("/api/me/export", { signal }),
          gcTime: 0,
          networkMode: "always",
        })
        .catch((error: unknown) => {
          throw explain(error, "Tu sesión venció. Entrá de nuevo para exportar.", "No se pudo exportar. Probá de nuevo.");
        });
      const name = `vigilia-${day(new Date())}.csv`;
      download(name, toCsv(data));
      const missing = registry.unsavedNotes();
      if (missing === 0) return { text: `Archivo listo: ${name}`, incomplete: false };
      const notes = missing === 1 ? "le falta una nota" : `le faltan ${missing} notas`;
      return { text: `Archivo listo, pero ${notes} sin guardar.`, incomplete: true };
    },

    /** Al abrir la hoja de borrado. */
    startDelete: () => {
      sameSheet.current = false;
    },

    deleteAccount: async (): Promise<void> => {
      requireOnline();
      const erase = async () => {
        try {
          const { campaigns } = await request<{ campaigns: Campaign[] }>("/api/campaigns");
          // Desde otra pestaña se pudo entrar con otra cuenta: se borra solo la que se está viendo.
          const seen = registry.campaigns;
          if (seen && !campaigns.some(({ id }) => seen.some((campaign) => campaign.id === id))) {
            throw new Error("La sesión cambió. Recargá la página y probá de nuevo.");
          }
        } catch (error) {
          if (!(error instanceof RequestFailure)) throw error;
          if (error.code === null) throw new Error("El servidor no responde. Probá en un minuto.", { cause: error });
          if (error.code !== "unauthenticated" || unsureAt.current === null) throw error;
          // La sesión valía al intentarlo: si ya no está, es que se borró. Fuera de esta hoja pudo cerrarse por otro motivo.
          if (sameSheet.current && Date.now() - unsureAt.current < DOUBT) return;
          throw new Error("Tu sesión se cerró. Entrá de nuevo para ver si la cuenta se borró.", { cause: error });
        }
        unsureAt.current = null;
        try {
          await request("/api/me", { method: "DELETE" });
        } catch (error) {
          if (error instanceof RequestFailure && (error.code === null || error.status >= 500)) {
            unsureAt.current = Date.now();
            sameSheet.current = true;
            throw new Error("No sabemos si llegó a borrarse. Probá de nuevo.", { cause: error });
          }
          throw error;
        }
      };
      try {
        await leave(erase, () => registry.discardNotes(), { deleted: true });
      } catch (error) {
        throw explain(error, "Tu sesión venció. Entrá de nuevo para borrar la cuenta.", "No se pudo borrar. Probá de nuevo.");
      }
    },
  };
}
