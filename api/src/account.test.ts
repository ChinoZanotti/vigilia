import type { AccountExport, Campaign } from "@vigilia/shared/api";
import pg from "pg";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest";
import { createSessions } from "./auth/sessions.ts";
import { createCampaigns } from "./campaigns/service.ts";
import { connect } from "./db/client.ts";
import { createLogger } from "./log.ts";
import { ORIGIN, testApp } from "./testing/app.ts";

const database = connect(inject("apiUrl"), createLogger({ write: () => undefined }));
const admin = new pg.Pool({ connectionString: inject("adminUrl"), max: 1 });
const sessions = createSessions(database);
const campaigns = createCampaigns(database);
const { app, logs } = testApp({ sessions, campaigns });

afterAll(() => Promise.all([database.close(), admin.end()]));
beforeEach(async () => {
  logs.length = 0;
  await admin.query("TRUNCATE users CASCADE");
});

/** Cuenta con dos campañas, una marca con nota y sesión en dos dispositivos. */
async function person(sub: string) {
  const token = await sessions.open(sub, null);
  const other = await sessions.open(sub, null);
  const userId = (await sessions.find(token))?.userId ?? "";
  const [first] = await campaigns.list(userId);
  if (!first) throw new Error("Falta la primera campaña");
  await campaigns.create(userId, "Vacía");
  await campaigns.setVisited(userId, first.id, "s04-1", { visited: true, done: true });
  await campaigns.setNotes(userId, first.id, "s04-1", { notes: `Nota de ${sub}`, notesVersion: 0 });
  await campaigns.setNotes(userId, first.id, "s04-2", { notes: "Sin visitar", notesVersion: 0 });
  // Se marcó y se desmarcó: no queda nada que contar.
  await campaigns.setVisited(userId, first.id, "s04-3", { visited: true });
  await campaigns.setVisited(userId, first.id, "s04-3", { visited: false });
  const cookie = (value: string) => `__Host-session=${value}`;
  return {
    userId,
    first,
    token,
    exported: () => request(app).get("/api/me/export").set("Cookie", cookie(token)),
    remove: (origin = ORIGIN) => request(app).delete("/api/me").set("Cookie", cookie(token)).set("Origin", origin),
    onOther: () => request(app).get("/api/me").set("Cookie", cookie(other)),
  };
}
/** Filas de cada tabla que llevan a ese usuario. */
async function rowsOf(userId: string) {
  const { rows } = await admin.query<{ users: number; sessions: number; campaigns: number; records: number }>(
    `SELECT (SELECT count(*)::int FROM users WHERE id = $1) AS users,
            (SELECT count(*)::int FROM sessions WHERE user_id = $1) AS sessions,
            (SELECT count(*)::int FROM campaigns WHERE user_id = $1) AS campaigns,
            (SELECT count(*)::int FROM place_records JOIN campaigns c ON c.id = campaign_id WHERE c.user_id = $1) AS records`,
    [userId],
  );
  return rows[0];
}
const total = async (table: string) => (await admin.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]?.n;

describe("exportar", () => {
  it("trae todas las campañas propias, con lo visitado y las notas, y nada ajeno", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const res = await a.exported();
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      campaigns: [
        {
          name: "Campaña 1",
          createdAt: a.first.createdAt,
          records: [
            { placeId: "s04-1", visited: true, done: true, notes: "Nota de a" },
            { placeId: "s04-2", visited: false, done: false, notes: "Sin visitar" },
          ],
        },
        { name: "Vacía", createdAt: expect.any(String) as string, records: [] },
      ],
    } satisfies AccountExport);
    expect((await b.exported()).text).not.toContain("Nota de a");
  });

  it("tiene un tope por hora y por usuario", async () => {
    const limited = testApp({ sessions, campaigns, limits: { exportsPerHour: 1 } }).app;
    const [a, b] = [await sessions.open("a", null), await sessions.open("b", null)];
    const get = async (token: string) => (await request(limited).get("/api/me/export").set("Cookie", `__Host-session=${token}`)).status;
    expect([await get(a), await get(a), await get(b)]).toEqual([200, 429, 200]);
  });
});

describe("borrar la cuenta", () => {
  it("no deja ninguna fila suya, cierra todos sus dispositivos y no toca a otra persona", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const before = await rowsOf(b.userId);
    expect(before).toEqual({ users: 1, sessions: 2, campaigns: 2, records: 3 });
    const res = await a.remove();
    expect(res.status).toBe(204);
    expect(res.headers["set-cookie"]?.[0]).toMatch(/^__Host-session=;.*Expires=Thu, 01 Jan 1970/);
    expect(await rowsOf(a.userId)).toEqual({ users: 0, sessions: 0, campaigns: 0, records: 0 });
    // Nada quedó suelto: lo que hay es todo de la otra persona.
    expect(await Promise.all(["users", "sessions", "campaigns", "place_records"].map(total))).toEqual([1, 2, 2, 3]);
    expect(await rowsOf(b.userId)).toEqual(before);
    expect((await a.onOther()).status).toBe(401);
    expect((await a.remove()).status).toBe(401);
    expect((await b.onOther()).status).toBe(200);
  });

  it("al volver a entrar se empieza de cero", async () => {
    const a = await person("a");
    await a.remove();
    const userId = (await sessions.find(await sessions.open("a", null)))?.userId ?? "";
    expect(userId).not.toBe(a.userId);
    expect(await campaigns.list(userId)).toMatchObject([{ name: "Campaña 1", visited: 0 }] satisfies Partial<Campaign>[]);
  });

  it("exige sesión y nuestro origen", async () => {
    const a = await person("a");
    expect((await a.remove("https://otro.example")).status).toBe(403);
    expect((await request(app).delete("/api/me").set("Origin", ORIGIN)).status).toBe(401);
    expect((await request(app).get("/api/me/export")).status).toBe(401);
    expect(await rowsOf(a.userId)).toMatchObject({ users: 1, campaigns: 2 });
  });

  it("lo registra sin decir de quién es", async () => {
    const a = await person("cuenta-secreta");
    await a.remove();
    const line = logs.find((entry) => entry.includes("account_deleted")) ?? "";
    expect(JSON.parse(line)).toMatchObject({ event: "account_deleted", requestId: expect.any(String) as string });
    expect(logs.join("")).not.toMatch(new RegExp(`cuenta-secreta|${a.userId}`));
  });

  it("con guardados y un ingreso a la vez no falla ni deja restos", async () => {
    for (let i = 0; i < 10; i++) {
      const a = await person("a");
      const save = (n: number) => campaigns.setVisited(a.userId, a.first.id, "s04-4", { visited: n % 2 === 0 }).catch(() => null);
      // Una sesión vencida, para que el ingreso también la purgue.
      await admin.query("UPDATE sessions SET expires_at = now() WHERE token_hash <> encode(sha256($1::bytea), 'hex')", [a.token]);
      const [res] = await Promise.all([a.remove(), save(0), save(1), sessions.open("a", a.token)]);
      // El ingreso reemplaza la sesión: si llegó antes que el pedido, el borrado ya no tiene con qué entrar.
      expect([204, 401]).toContain(res.status);
      if (res.status === 401) continue;
      expect(await rowsOf(a.userId)).toEqual({ users: 0, sessions: 0, campaigns: 0, records: 0 });
      expect(await total("users")).toBeLessThanOrEqual(1);
    }
  });
});
