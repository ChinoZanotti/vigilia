import { createHash, createHmac, randomBytes } from "node:crypto";
import { and, eq, gt, lt, lte, or, sql } from "drizzle-orm";
import { countCampaigns, insertCampaign } from "../campaigns/repository.ts";
import type { Database } from "../db/client.ts";
import { sessions, users } from "../db/schema.ts";

export const SESSION_DAYS = 30;
const idleLimit = sql`now() - interval '7 days'`;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const isToken = (value: string) => /^[\w-]{43}$/.test(value);

export interface Session {
  userId: string;
  /**
   * Para los límites de uso: es el mismo si la persona borra la cuenta y vuelve a entrar. Vale solo mientras
   * corre el proceso y no se guarda ni se registra.
   */
  person: string;
}

export interface Sessions {
  /** Abre una sesión nueva y cierra la anterior del mismo navegador, si había. */
  open: (googleSub: string, previousToken: string | null) => Promise<string>;
  /** Devuelve de quién es, o null si la sesión no existe o venció. */
  find: (token: string) => Promise<Session | null>;
  close: (token: string) => Promise<void>;
  /** Borra la cuenta con todo lo suyo: campañas, registros y sesiones de todos sus dispositivos. */
  deleteAccount: (userId: string) => Promise<void>;
}

export function createSessions({ db, transaction }: Pick<Database, "db" | "transaction">): Sessions {
  const personKey = randomBytes(32);
  return {
    async open(googleSub, previousToken) {
      const token = randomBytes(32).toString("base64url");
      await transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({ googleSub })
          .onConflictDoUpdate({ target: users.googleSub, set: { googleSub } })
          .returning({ id: users.id });
        if (!user) throw new Error("No se obtuvo el usuario");
        // Después del usuario, en el mismo orden que el borrado de la cuenta: al revés se trabarían entre sí.
        await tx.delete(sessions).where(or(lte(sessions.expiresAt, sql`now()`), lte(sessions.lastUsedAt, idleLimit)));
        if (previousToken && isToken(previousToken)) {
          await tx.delete(sessions).where(eq(sessions.tokenHash, hash(previousToken)));
        }
        // El upsert dejó tomada la fila del usuario: dos ingresos a la vez no duplican la campaña.
        if (!(await countCampaigns(tx, user.id))) await insertCampaign(tx, user.id, "Campaña 1");
        await tx.insert(sessions).values({
          tokenHash: hash(token),
          userId: user.id,
          expiresAt: sql`now() + make_interval(days => ${SESSION_DAYS})`,
        });
      });
      return token;
    },

    async find(token) {
      if (!isToken(token)) return null;
      const tokenHash = hash(token);
      const [session] = await db
        .select({ userId: sessions.userId, googleSub: users.googleSub, stale: sql<boolean>`${sessions.lastUsedAt} < now() - interval '1 hour'` })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, sql`now()`), gt(sessions.lastUsedAt, idleLimit)));
      if (!session) return null;
      if (session.stale) {
        await db
          .update(sessions)
          .set({ lastUsedAt: sql`now()` })
          .where(and(eq(sessions.tokenHash, tokenHash), lt(sessions.lastUsedAt, sql`now() - interval '1 hour'`)));
      }
      return { userId: session.userId, person: createHmac("sha256", personKey).update(session.googleSub).digest("base64url") };
    },

    async close(token) {
      if (isToken(token)) await db.delete(sessions).where(eq(sessions.tokenHash, hash(token)));
    },

    async deleteAccount(userId) {
      // Lo demás se borra en cascada, en la misma sentencia.
      await db.delete(users).where(eq(users.id, userId));
    },
  };
}
