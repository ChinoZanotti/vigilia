import type { AbilityPriority, CrewChange, CrewMember, Priority } from "@vigilia/shared/api";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { abilityPriorities, campaigns, crewMembers } from "../db/schema.ts";

const memberColumns = {
  id: crewMembers.id,
  abilityId: crewMembers.abilityId,
  section: crewMembers.section,
  rank: crewMembers.rank,
};
const priorityColumns = { abilityId: abilityPriorities.abilityId, priority: abilityPriorities.priority };

/** El dueño va en la propia consulta: el id de un tripulante ajeno no encuentra nada. */
const mine = (db: Db, userId: string, campaignId: string, id: string) =>
  and(
    eq(crewMembers.id, id),
    inArray(
      crewMembers.campaignId,
      db.select({ id: campaigns.id }).from(campaigns).where(and(eq(campaigns.id, campaignId), eq(campaigns.userId, userId))),
    ),
  );

/** null si la campaña no existe o es de otra persona. */
export async function listCrew(db: Db, userId: string, campaignId: string): Promise<CrewMember[] | null> {
  const rows = await db
    .select({ member: memberColumns })
    .from(campaigns)
    .leftJoin(crewMembers, eq(crewMembers.campaignId, campaigns.id))
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.userId, userId)))
    .orderBy(asc(crewMembers.createdAt), asc(crewMembers.id));
  if (!rows.length) return null;
  return rows.flatMap(({ member }) => member ?? []);
}

/** Requiere holdCampaign en la misma transacción, igual que las dos siguientes. */
export async function findMember(tx: Db, campaignId: string, id: string): Promise<CrewMember | null> {
  const [row] = await tx.select(memberColumns).from(crewMembers).where(and(eq(crewMembers.campaignId, campaignId), eq(crewMembers.id, id)));
  return row ?? null;
}

export async function countCrew(tx: Db, campaignId: string): Promise<number> {
  const [row] = await tx.select({ total: count() }).from(crewMembers).where(eq(crewMembers.campaignId, campaignId));
  return row?.total ?? 0;
}

export async function insertMember(
  tx: Db,
  campaignId: string,
  { id, abilityId, section, rank }: CrewMember,
): Promise<CrewMember> {
  const [row] = await tx.insert(crewMembers).values({ campaignId, id, abilityId, section, rank }).returning(memberColumns);
  if (!row) throw new Error("No se guardó el tripulante");
  return row;
}

export async function updateMember(db: Db, userId: string, campaignId: string, id: string, change: CrewChange): Promise<CrewMember | null> {
  const [row] = await db
    .update(crewMembers)
    .set({
      ...(change.section !== undefined && { section: change.section }),
      ...(change.rank !== undefined && { rank: change.rank }),
      updatedAt: sql`now()`,
    })
    .where(mine(db, userId, campaignId, id))
    .returning(memberColumns);
  return row ?? null;
}

export async function deleteMember(db: Db, userId: string, campaignId: string, id: string): Promise<boolean> {
  const rows = await db.delete(crewMembers).where(mine(db, userId, campaignId, id)).returning({ id: crewMembers.id });
  return rows.length > 0;
}

/** null si la campaña no existe o es de otra persona. */
export async function listPriorities(db: Db, userId: string, campaignId: string): Promise<AbilityPriority[] | null> {
  const rows = await db
    .select({ priority: priorityColumns })
    .from(campaigns)
    .leftJoin(abilityPriorities, eq(abilityPriorities.userId, campaigns.userId))
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.userId, userId)))
    .orderBy(asc(abilityPriorities.abilityId));
  if (!rows.length) return null;
  return rows.flatMap(({ priority }) => priority ?? []);
}

/** Requiere lockUser en la misma transacción. Con null queda sin marcar. */
export async function savePriority(tx: Db, userId: string, abilityId: string, priority: Priority | null): Promise<void> {
  if (priority === null) {
    await tx.delete(abilityPriorities).where(and(eq(abilityPriorities.userId, userId), eq(abilityPriorities.abilityId, abilityId)));
    return;
  }
  await tx
    .insert(abilityPriorities)
    .values({ userId, abilityId, priority })
    .onConflictDoUpdate({ target: [abilityPriorities.userId, abilityPriorities.abilityId], set: { priority, updatedAt: sql`now()` } });
}
