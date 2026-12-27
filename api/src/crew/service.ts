import { abilities } from "@vigilia/shared";
import { LIMITS, type AbilityPriority, type CrewChange, type CrewInput, type CrewMember, type Priority } from "@vigilia/shared/api";
import { holdCampaign, lockUser } from "../campaigns/repository.ts";
import type { Database } from "../db/client.ts";
import { AppError, notFound } from "../http/errors.ts";
import * as repository from "./repository.ts";

const abilityIds = new Set(abilities.map((ability) => ability.id));

export type Crew = ReturnType<typeof createCrew>;

/** Tripulantes de cada campaña y prioridades de la cuenta. Gana el último cambio: no hay texto que perder. */
export function createCrew({ db, transaction }: Pick<Database, "db" | "transaction">) {
  return {
    async list(userId: string, campaignId: string): Promise<CrewMember[]> {
      const crew = await repository.listCrew(db, userId, campaignId);
      if (!crew) throw notFound();
      return crew;
    },

    /** El id lo pone el front: repetir un alta que ya llegó devuelve lo guardado, sin duplicarlo ni pisarlo. */
    async add(userId: string, campaignId: string, input: CrewInput): Promise<{ member: CrewMember; created: boolean }> {
      if (!abilityIds.has(input.abilityId)) throw new AppError(400, "bad_request", "La petición no es válida.");
      return transaction(async (tx) => {
        await lockUser(tx, userId);
        if (!(await holdCampaign(tx, userId, campaignId))) throw notFound();
        // Antes que el tope: si no, reintentar la última que entraba daría error.
        const saved = await repository.findMember(tx, campaignId, input.id);
        if (saved) return { member: saved, created: false };
        if ((await repository.countCrew(tx, campaignId)) >= LIMITS.crew) {
          throw new AppError(409, "crew_limit", `Llegaste al máximo de ${LIMITS.crew} tripulantes en esta campaña.`);
        }
        return { member: await repository.insertMember(tx, campaignId, input), created: true };
      });
    },

    /** Nunca crea: si se quitó desde otro dispositivo, no revive. */
    async change(userId: string, campaignId: string, id: string, change: CrewChange): Promise<CrewMember> {
      const member = await repository.updateMember(db, userId, campaignId, id, change);
      if (!member) throw notFound();
      return member;
    },

    async remove(userId: string, campaignId: string, id: string): Promise<void> {
      if (!(await repository.deleteMember(db, userId, campaignId, id))) throw notFound();
    },

    /** La campaña solo confirma de quién es la sesión: las prioridades valen para todas. */
    async priorities(userId: string, campaignId: string): Promise<AbilityPriority[]> {
      const priorities = await repository.listPriorities(db, userId, campaignId);
      if (!priorities) throw notFound();
      return priorities;
    },

    async setPriority(userId: string, campaignId: string, abilityId: string, priority: Priority | null): Promise<void> {
      if (!abilityIds.has(abilityId)) throw notFound();
      await transaction(async (tx) => {
        await lockUser(tx, userId);
        if (!(await holdCampaign(tx, userId, campaignId))) throw notFound();
        await repository.savePriority(tx, userId, abilityId, priority);
      });
    },
  };
}
