import type { AccountExport, Campaign, PlaceRecord, SavedRecord, VisitedInput } from "@vigilia/shared/api";
import { and, asc, count, eq, ne, or, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { campaigns, placeRecords, users } from "../db/schema.ts";
import { AppError } from "../http/errors.ts";

const campaignColumns = {
  id: campaigns.id,
  name: campaigns.name,
  createdAt: campaigns.createdAt,
  // Con el nombre de la tabla a la vista: Drizzle lo omite y acá hay dos.
  visited: sql<number>`(
    SELECT count(*)::int FROM ${placeRecords}
    WHERE ${placeRecords}.campaign_id = ${campaigns}.id AND ${placeRecords}.visited
  )`,
};
const savedColumns = {
  placeId: placeRecords.placeId,
  visited: placeRecords.visited,
  // Una versión anterior de la API puede desmarcar visitado sin tocar done.
  done: sql<boolean>`(${placeRecords}.visited AND ${placeRecords}.done)`,
  notesVersion: placeRecords.notesVersion,
};
const recordColumns = { ...savedColumns, notes: placeRecords.notes };
const toCampaign = (row: Omit<Campaign, "createdAt"> & { createdAt: Date }): Campaign => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});
const mine = (userId: string, id: string) => and(eq(campaigns.id, id), eq(campaigns.userId, userId));

/** Ordena los cambios de un mismo usuario, para que los topes se cumplan con pedidos simultáneos. */
export async function lockUser(tx: Db, userId: string): Promise<void> {
  const rows = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("no key update");
  // La cuenta se borró mientras llegaba el pedido.
  if (!rows.length) throw new AppError(401, "unauthenticated", "Ingresá para continuar.");
}

/** Comprueba que la campaña sea del usuario e impide que se borre hasta terminar la transacción. */
export async function holdCampaign(tx: Db, userId: string, id: string): Promise<boolean> {
  const rows = await tx.select({ id: campaigns.id }).from(campaigns).where(mine(userId, id)).for("key share");
  return rows.length > 0;
}

export async function countCampaigns(db: Db, userId: string): Promise<number> {
  const [row] = await db.select({ total: count() }).from(campaigns).where(eq(campaigns.userId, userId));
  return row?.total ?? 0;
}

export async function listCampaigns(db: Db, userId: string): Promise<Campaign[]> {
  const rows = await db
    .select(campaignColumns)
    .from(campaigns)
    .where(eq(campaigns.userId, userId))
    .orderBy(asc(campaigns.createdAt), asc(campaigns.id));
  return rows.map(toCampaign);
}

export async function insertCampaign(db: Db, userId: string, name: string): Promise<Campaign> {
  const [row] = await db.insert(campaigns).values({ userId, name }).returning(campaignColumns);
  if (!row) throw new Error("No se creó la campaña");
  return toCampaign(row);
}

export async function renameCampaign(db: Db, userId: string, id: string, name: string): Promise<Campaign | null> {
  const [row] = await db
    .update(campaigns)
    .set({ name, updatedAt: sql`now()` })
    .where(mine(userId, id))
    .returning(campaignColumns);
  return row ? toCampaign(row) : null;
}

export async function deleteCampaign(db: Db, userId: string, id: string): Promise<void> {
  await db.delete(campaigns).where(mine(userId, id));
}

/** null si la campaña no existe o es de otra persona. */
export async function listRecords(db: Db, userId: string, campaignId: string): Promise<PlaceRecord[] | null> {
  const rows = await db
    .select({ record: recordColumns })
    .from(campaigns)
    .leftJoin(placeRecords, eq(placeRecords.campaignId, campaigns.id))
    .where(mine(userId, campaignId))
    .orderBy(asc(placeRecords.placeId));
  if (!rows.length) return null;
  return rows.flatMap(({ record }) => record ?? []);
}

/** En una sola consulta, para que todo sea del mismo momento. */
export async function exportCampaigns(db: Db, userId: string): Promise<AccountExport["campaigns"]> {
  const { placeId, visited, done, notes } = recordColumns;
  const rows = await db
    .select({ id: campaigns.id, name: campaigns.name, createdAt: campaigns.createdAt, record: { placeId, visited, done, notes } })
    .from(campaigns)
    .leftJoin(placeRecords, and(eq(placeRecords.campaignId, campaigns.id), or(placeRecords.visited, ne(placeRecords.notes, ""))))
    .where(eq(campaigns.userId, userId))
    .orderBy(asc(campaigns.createdAt), asc(campaigns.id), asc(placeRecords.placeId));
  const found = new Map<string, AccountExport["campaigns"][number]>();
  for (const { id, name, createdAt, record } of rows) {
    const campaign = found.get(id) ?? { name, createdAt: createdAt.toISOString(), records: [] };
    if (record) campaign.records.push(record);
    found.set(id, campaign);
  }
  return [...found.values()];
}

const ofUser = (userId: string, campaignId: string, placeId: string) =>
  and(eq(placeRecords.campaignId, campaignId), eq(placeRecords.placeId, placeId), eq(campaigns.userId, userId));

export async function findRecord(db: Db, userId: string, campaignId: string, placeId: string): Promise<PlaceRecord | null> {
  const [row] = await db
    .select(recordColumns)
    .from(placeRecords)
    .innerJoin(campaigns, eq(campaigns.id, placeRecords.campaignId))
    .where(ofUser(userId, campaignId, placeId));
  return row ?? null;
}

/** Bytes de las demás notas del usuario, en todas sus campañas. */
export async function otherNotesSize(db: Db, userId: string, campaignId: string, placeId: string): Promise<number> {
  const [row] = await db
    .select({ bytes: sql<number>`coalesce(sum(octet_length(${placeRecords.notes})), 0)::int` })
    .from(placeRecords)
    .innerJoin(campaigns, eq(campaigns.id, placeRecords.campaignId))
    .where(
      and(
        eq(campaigns.userId, userId),
        sql`(${ne(placeRecords.campaignId, campaignId)} OR ${ne(placeRecords.placeId, placeId)})`,
      ),
    );
  return row?.bytes ?? 0;
}

/** Requiere holdCampaign en la misma transacción. */
export async function saveRecord(
  tx: Db,
  campaignId: string,
  placeId: string,
  change: VisitedInput | { notes: string; notesVersion: number },
): Promise<SavedRecord> {
  // En una sola escritura, sin leer antes: dos pedidos a la vez no pueden dejar done sin visitado.
  const kept = sql<boolean>`(${placeRecords}.visited AND ${placeRecords}.done)`;
  const [inserted, updated] =
    "visited" in change
      ? [
          { visited: change.visited, done: change.done ?? false },
          { visited: change.visited, done: change.visited ? (change.done ?? kept) : false },
        ]
      : [change, change];
  const [row] = await tx
    .insert(placeRecords)
    .values({ campaignId, placeId, ...inserted })
    .onConflictDoUpdate({
      target: [placeRecords.campaignId, placeRecords.placeId],
      set: { ...updated, updatedAt: sql`now()` },
    })
    .returning(savedColumns);
  if (!row) throw new Error("No se guardó el registro");
  return row;
}
