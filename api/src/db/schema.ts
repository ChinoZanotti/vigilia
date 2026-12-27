import { bigint, boolean, date, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const instant = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  googleSub: text("google_sub").notNull().unique(),
  createdAt: instant("created_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 del token: el token solo lo tiene el navegador. */
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: instant("created_at").notNull().defaultNow(),
    lastUsedAt: instant("last_used_at").notNull().defaultNow(),
    expiresAt: instant("expires_at").notNull(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text().notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (table) => [index("campaigns_user_id_idx").on(table.userId)],
);

/** Consumo de todos juntos, por día UTC. Sin datos de nadie: por eso no cuelga de users. */
export const dailyUsage = pgTable("daily_usage", {
  day: date().primaryKey(),
  bytes: bigint({ mode: "number" }).notNull(),
});

/** Un lugar sin fila equivale a no visitado y sin nota. */
export const placeRecords = pgTable(
  "place_records",
  {
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    /** Id del catálogo, que es estático y no está en la base. */
    placeId: text("place_id").notNull(),
    visited: boolean().notNull().default(false),
    /** «Nada pendiente». Solo vale con visited: la API lo asegura al escribir y al leer. */
    done: boolean().notNull().default(false),
    notes: text().notNull().default(""),
    notesVersion: integer("notes_version").notNull().default(0),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.campaignId, table.placeId] })],
);
