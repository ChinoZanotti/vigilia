import { systems } from "@vigilia/shared";
import { LIMITS, type AccountExport, type Campaign, type NotesInput, type PlaceRecord, type SavedRecord, type VisitedInput } from "@vigilia/shared/api";
import type { Database } from "../db/client.ts";
import { AppError, notFound } from "../http/errors.ts";
import * as repository from "./repository.ts";

const placeIds = new Set(systems.flatMap((system) => system.places.map((place) => place.id)));

export type Campaigns = ReturnType<typeof createCampaigns>;

/** Lo ajeno y lo inexistente responden igual: no se revela qué existe. */
export function createCampaigns({ db, transaction }: Pick<Database, "db" | "transaction">) {
  return {
    list: (userId: string): Promise<Campaign[]> => repository.listCampaigns(db, userId),

    exportAll: async (userId: string): Promise<AccountExport> => ({ campaigns: await repository.exportCampaigns(db, userId) }),

    create: (userId: string, name: string): Promise<Campaign> =>
      transaction(async (tx) => {
        await repository.lockUser(tx, userId);
        if ((await repository.countCampaigns(tx, userId)) >= LIMITS.campaigns) {
          throw new AppError(409, "campaign_limit", `Llegaste al máximo de ${LIMITS.campaigns} campañas.`);
        }
        return repository.insertCampaign(tx, userId, name);
      }),

    async rename(userId: string, id: string, name: string): Promise<Campaign> {
      const campaign = await repository.renameCampaign(db, userId, id, name);
      if (!campaign) throw notFound();
      return campaign;
    },

    remove: (userId: string, id: string): Promise<void> =>
      transaction(async (tx) => {
        await repository.lockUser(tx, userId);
        if (!(await repository.holdCampaign(tx, userId, id))) throw notFound();
        if ((await repository.countCampaigns(tx, userId)) <= 1) {
          throw new AppError(409, "last_campaign", "No podés borrar tu única campaña. Creá otra primero.");
        }
        await repository.deleteCampaign(tx, userId, id);
      }),

    async records(userId: string, campaignId: string): Promise<PlaceRecord[]> {
      const records = await repository.listRecords(db, userId, campaignId);
      if (!records) throw notFound();
      return records;
    },

    /** Gana el último cambio. No toca la nota. Desmarcar visitado quita también «nada pendiente». */
    async setVisited(userId: string, campaignId: string, placeId: string, input: VisitedInput): Promise<SavedRecord> {
      if (!placeIds.has(placeId)) throw notFound();
      return transaction(async (tx) => {
        if (!(await repository.holdCampaign(tx, userId, campaignId))) throw notFound();
        return repository.saveRecord(tx, campaignId, placeId, input);
      });
    },

    /** Solo guarda si la nota no cambió desde la versión indicada. */
    async setNotes(userId: string, campaignId: string, placeId: string, input: NotesInput): Promise<SavedRecord> {
      if (!placeIds.has(placeId)) throw notFound();
      return transaction(async (tx) => {
        await repository.lockUser(tx, userId);
        if (!(await repository.holdCampaign(tx, userId, campaignId))) throw notFound();
        const current = (await repository.findRecord(tx, userId, campaignId, placeId)) ?? {
          placeId,
          visited: false,
          done: false,
          notes: "",
          notesVersion: 0,
        };
        // Mismo texto: es un reintento de algo ya guardado, no un conflicto.
        if (current.notes === input.notes) {
          return { placeId, visited: current.visited, done: current.done, notesVersion: current.notesVersion };
        }
        if (current.notesVersion !== input.notesVersion) {
          throw new AppError(409, "notes_conflict", "Esta nota cambió en otro dispositivo.", { current });
        }
        const size = Buffer.byteLength(input.notes);
        // Achicar una nota siempre se puede, aunque el total ya esté pasado.
        if (size > Buffer.byteLength(current.notes)) {
          const others = await repository.otherNotesSize(tx, userId, campaignId, placeId);
          if (others + size > LIMITS.notesPerUser) {
            throw new AppError(409, "notes_quota", "No queda espacio para más notas. Acortá o borrá alguna.");
          }
        }
        return repository.saveRecord(tx, campaignId, placeId, {
          notes: input.notes,
          notesVersion: current.notesVersion + 1,
        });
      });
    },
  };
}
