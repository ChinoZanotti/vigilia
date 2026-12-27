import pg from "pg";
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest";
import { sql } from "drizzle-orm";
import { connect } from "../db/client.ts";
import { notFound } from "../http/errors.ts";
import { createLogger } from "../log.ts";
import { createSessions } from "./sessions.ts";

const database = connect(inject("apiUrl"), createLogger({ write: () => undefined }));
const admin = new pg.Pool({ connectionString: inject("adminUrl"), max: 1 });
const sessions = createSessions(database);
const { db, transaction, close } = database;

beforeEach(() => admin.query("TRUNCATE users CASCADE"));
afterAll(() => Promise.all([close(), admin.end()]));

const count = async (table: "users" | "sessions") =>
  Number((await admin.query<{ n: string }>(`SELECT count(*) AS n FROM ${table}`)).rows[0]?.n);
const age = (column: "last_used_at" | "expires_at", interval: string) =>
  admin.query(`UPDATE sessions SET ${column} = now() - interval '${interval}'`);

describe("sesiones", () => {
  it("reconoce al mismo usuario en cada ingreso y separa a los distintos", async () => {
    const a = await sessions.find(await sessions.open("sub-a", null));
    expect(a?.userId).toMatch(/^[\da-f-]{36}$/);
    expect(await sessions.find(await sessions.open("sub-a", null))).toEqual(a);
    const b = await sessions.find(await sessions.open("sub-b", null));
    expect(b?.userId).not.toBe(a?.userId);
    expect(b?.person).not.toBe(a?.person);
    expect(await count("users")).toBe(2);
  });

  it("guarda solo el hash del token y vence a los 30 días", async () => {
    const token = await sessions.open("sub-a", null);
    const { rows } = await admin.query<{ token_hash: string; days: number }>(
      "SELECT token_hash, extract(day FROM expires_at - created_at)::int AS days FROM sessions",
    );
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(rows[0]?.token_hash).toMatch(/^[\da-f]{64}$/);
    expect(rows[0]?.token_hash).not.toBe(token);
    expect(rows[0]?.days).toBe(30);
  });

  it("reemplaza la sesión anterior del mismo navegador y conserva las de otros", async () => {
    const phone = await sessions.open("sub-a", null);
    const old = await sessions.open("sub-a", null);
    const renewed = await sessions.open("sub-a", old);
    expect(await sessions.find(old)).toBeNull();
    expect(await sessions.find(phone)).not.toBeNull();
    expect(await sessions.find(renewed)).not.toBeNull();
  });

  it("cierra solo la sesión indicada", async () => {
    const a = await sessions.open("sub-a", null);
    const b = await sessions.open("sub-a", null);
    await sessions.close(a);
    expect(await sessions.find(a)).toBeNull();
    expect(await sessions.find(b)).not.toBeNull();
  });

  it.each([
    ["7 días sin uso", "last_used_at", "7 days 1 minute"],
    ["30 días en total", "expires_at", "1 minute"],
  ] as const)("vence tras %s y se purga en el próximo ingreso", async (_name, column, interval) => {
    const token = await sessions.open("sub-a", null);
    await age(column, interval);
    expect(await sessions.find(token)).toBeNull();
    await sessions.open("sub-b", null);
    expect(await count("sessions")).toBe(1);
  });

  it("renueva el último uso como mucho una vez por hora", async () => {
    const token = await sessions.open("sub-a", null);
    const minutes = async () => {
      await sessions.find(token);
      const { rows } = await admin.query<{ m: number }>(
        "SELECT round(extract(epoch FROM now() - last_used_at) / 60)::int AS m FROM sessions",
      );
      return rows[0]?.m;
    };
    await age("last_used_at", "50 minutes");
    expect(await minutes()).toBe(50);
    await age("last_used_at", "6 days");
    expect(await minutes()).toBe(0);
  });

  it("para los límites, reconoce a quien borró la cuenta y volvió a entrar, sin dar su identificador", async () => {
    const before = await sessions.find(await sessions.open("sub-a", null));
    await sessions.deleteAccount(before?.userId ?? "");
    const after = await sessions.find(await sessions.open("sub-a", null));
    expect(after?.userId).not.toBe(before?.userId);
    expect(after?.person).toBe(before?.person);
    expect(after?.person).not.toContain("sub-a");
    expect((await createSessions(database).find(await sessions.open("sub-a", null)))?.person).not.toBe(after?.person);
  });

  it("rechaza tokens mal formados sin consultar la base", async () => {
    const offline = createSessions({ db: null as unknown as typeof db, transaction });
    for (const token of ["", "corto", "a".repeat(44), `${"a".repeat(42)}'`]) {
      expect(await offline.find(token)).toBeNull();
    }
  });

  it("soporta dos primeros ingresos simultáneos del mismo usuario", async () => {
    const tokens = await Promise.all([sessions.open("sub-a", null), sessions.open("sub-a", null)]);
    const ids = await Promise.all(tokens.map((token) => sessions.find(token)));
    expect(ids[0]).toEqual(ids[1]);
    expect(await count("users")).toBe(1);
  });
});

describe("cortes de la base", () => {
  it("un corte en medio de una transacción no tira el proceso, no agota las conexiones y revierte", async () => {
    // Más cortes que conexiones tiene el pool.
    for (let n = 0; n < 7; n++) {
      const cut = transaction(async (tx) => {
        await tx.execute(sql`INSERT INTO users (google_sub) VALUES ('sub-cortado')`);
        const { rows } = await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`);
        await admin.query("SELECT pg_terminate_backend($1)", [rows[0]?.pid]);
        await tx.execute(sql`SELECT 1`);
      });
      await expect(cut).rejects.toThrow();
    }
    expect(await count("users")).toBe(0);
    expect(await sessions.find(await sessions.open("sub-a", null))).not.toBeNull();
  });

  it("revierte todo si la acción falla", async () => {
    const failed = transaction(async (tx) => {
      await tx.execute(sql`INSERT INTO users (google_sub) VALUES ('sub-fallido')`);
      throw new Error("falla");
    });
    await expect(failed).rejects.toThrow("falla");
    expect(await count("users")).toBe(0);
  });

  it("ante un rechazo previsto revierte y conserva la conexión; ante una falla la descarta", async () => {
    // Una sola conexión en uso: el pool entrega siempre la misma mientras siga viva.
    const single = connect(inject("apiUrl"), createLogger({ write: () => undefined }));
    const pid = () => single.transaction(async (tx) => (await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`)).rows[0]?.pid);
    const failWith = (error: Error) =>
      single.transaction(async (tx) => {
        await tx.execute(sql`INSERT INTO users (google_sub) VALUES ('sub-rechazado')`);
        throw error;
      });
    try {
      const before = await pid();
      await expect(failWith(notFound())).rejects.toMatchObject({ status: 404 });
      expect(await pid()).toBe(before);
      await expect(failWith(new Error("falla"))).rejects.toThrow("falla");
      expect(await pid()).not.toBe(before);
      expect(await count("users")).toBe(0);
    } finally {
      await single.close();
    }
  });

  it("la base corta sola las consultas colgadas de la API", async () => {
    const show = async (name: string) => (await db.execute(sql.raw(`SHOW ${name}`))).rows[0]?.[name];
    expect(await show("statement_timeout")).toBe("8s");
    expect(await show("idle_in_transaction_session_timeout")).toBe("15s");
  });
});

it("la API no puede cambiar la estructura de la base", async () => {
  for (const query of ["CREATE TABLE x (id int)", "ALTER TABLE users ADD x int", "DROP TABLE sessions", "TRUNCATE users"]) {
    await expect(db.execute(query)).rejects.toThrow();
  }
});
