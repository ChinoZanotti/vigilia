import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { Logger } from "pino";
import { AppError, errorCode } from "../http/errors.ts";

export type Db = NodePgDatabase;

export interface Database {
  db: Db;
  /**
   * Usar siempre esta y no db.transaction: la de Drizzle no libera bien la conexión si la base se corta.
   * Adentro, las consultas van de a una: con Promise.all, una podría salir después de revertir.
   */
  transaction: <T>(action: (tx: Db) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
}

export function connect(connectionString: string, logger: Logger): Database {
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    // Neon se duerme a los 5 minutos: despertarlo tarda, pero no puede colgar la petición.
    connectionTimeoutMillis: 10_000,
    query_timeout: 10_000,
    idleTimeoutMillis: 30_000,
  });
  // Neon corta conexiones, ociosas o en uso. Sin estos dos oyentes, un corte tiraría el proceso.
  pool.on("connect", (client) => {
    client.on("error", (error) => {
      logger.warn({ event: "db_connection_lost", code: errorCode(error) });
    });
  });
  pool.on("error", () => undefined);

  async function transaction<T>(action: (tx: Db) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    let reusable = false;
    try {
      await client.query("BEGIN");
      const result = await action(drizzle(client));
      await client.query("COMMIT");
      reusable = true;
      return result;
    } catch (error) {
      // Un rechazo previsto no rompe la conexión: se revierte y vuelve al pool.
      if (error instanceof AppError) {
        reusable = await client.query("ROLLBACK").then(
          () => true,
          () => false,
        );
      }
      throw error;
    } finally {
      // Ante cualquier otra falla se destruye la conexión y Postgres revierte los cambios.
      client.release(!reusable);
    }
  }
  return { db: drizzle(pool), transaction, close: () => pool.end() };
}
