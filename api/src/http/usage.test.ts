import pg from "pg";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, inject, it, vi } from "vitest";
import type { Sessions } from "../auth/sessions.ts";
import { connect } from "../db/client.ts";
import { createLogger } from "../log.ts";
import { ORIGIN, SESSION, signedIn, testApp } from "../testing/app.ts";
import { addUsage, createUsage, DAILY_BYTES, type AddUsage } from "./usage.ts";

const NOTES = "x".repeat(20_000);
/** Una respuesta de NOTES cuesta unos 42 kB: el doble del texto y las cabeceras. */
const COST = 42_004;

/** La base, en memoria. Sobrevive a crear otro medidor, como a un reinicio. */
function store() {
  const days = new Map<string, number>();
  const add: AddUsage = (day, bytes) => {
    days.set(day, (days.get(day) ?? 0) + bytes);
    return Promise.resolve(days.get(day) ?? 0);
  };
  return { days, add: vi.fn(add) };
}

function setup({ total = 1e9, person = 1e9, at = "2027-01-10T20:30:00Z", base = store() } = {}) {
  const clock = { at: new Date(at) };
  const lines: string[] = [];
  const logger = createLogger({ write: (line) => void lines.push(line) });
  const usage = createUsage({ add: base.add, logger, limits: { total, person }, now: () => clock.at });
  let who = { userId: "u1", person: "p1" };
  const sessions: Sessions = { ...signedIn, find: () => Promise.resolve(who) };
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  let reads = 0;
  const { app } = testApp({
    sessions,
    usage,
    register(a) {
      a.get("/api/notas", (_req, res) => void res.json(NOTES));
      a.get("/api/x/records", async (_req, res) => {
        reads++;
        await held;
        res.json(NOTES);
      });
      a.put("/api/notas", (_req, res) => void res.json({}));
      a.get("/api/campaigns", (_req, res) => void res.json({}));
    },
  });
  const get = (path = "/api/notas") => request(app).get(path).set("Cookie", SESSION);
  return { app, base, usage, lines, clock, get, release, reads: () => reads, as: (userId: string, person: string) => void (who = { userId, person }) };
}

describe("tope diario", () => {
  it("cuenta lo enviado dos veces y lo recibido una", async () => {
    const { app, base, usage, get } = setup();
    await get();
    await usage.flush();
    expect(base.days.get("2027-01-10")).toBe(COST);
    await request(app).put("/api/notas").set("Cookie", SESSION).set("Origin", ORIGIN).send({ notes: "ñ".repeat(100) });
    await usage.flush();
    expect(base.days.get("2027-01-10")).toBe(COST + 2 * 1_002 + 212);
  });

  it("no se elude pidiendo solo las cabeceras ni con una copia guardada: la base ya mandó todo", async () => {
    const { app, base, usage, get } = setup();
    await request(app).head("/api/notas").set("Cookie", SESSION);
    expect((await get().set("If-None-Match", "*")).status).toBe(200);
    await usage.flush();
    expect(base.days.get("2027-01-10")).toBe(2 * COST);
  });

  it("frena a una persona sin frenar al resto, aunque borre la cuenta y vuelva a entrar", async () => {
    const { get, as, lines } = setup({ person: COST });
    expect((await get()).status).toBe(200);
    const blocked = await get();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toMatchObject({ code: "rate_limited", message: "Llegaste al tope de uso de hoy. Probá de nuevo en unas 4 horas." });
    as("cuenta-nueva", "p1");
    expect((await get()).status).toBe(429);
    as("u2", "p2");
    expect((await get()).status).toBe(200);
    // Una sola vez, y sin decir de quién.
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("daily_person");
    expect(lines[0]).not.toMatch(/p1|u1/);
  });

  it("frena a todos al llegar al total, aunque la API se reinicie, y se renueva al otro día", async () => {
    const base = store();
    const first = setup({ total: COST, base });
    expect((await first.get()).status).toBe(200);
    await first.usage.flush();
    const { get, as, clock } = setup({ total: COST, base, at: "2027-01-10T23:30:00Z" });
    as("u2", "p2");
    const blocked = await get();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.message).toBe("Vigilia llegó al tope de uso de hoy. Probá de nuevo en menos de una hora.");
    clock.at = new Date("2027-01-11T00:00:01Z");
    expect((await get()).status).toBe(200);
  });

  it("deja borrar la cuenta y leer la lista de campañas, que el front necesita para eso", async () => {
    const { app, get } = setup({ total: 0 });
    expect((await get()).status).toBe(429);
    expect((await get("/api/campaigns")).status).not.toBe(429);
    expect((await request(app).delete("/api/me").set("Cookie", SESSION).set("Origin", ORIGIN)).status).toBe(204);
    expect((await request(app).post("/api/auth/logout").set("Cookie", SESSION).set("Origin", ORIGIN)).status).toBe(204);
    expect((await request(app).get("/api/me/export").set("Cookie", SESSION)).status).toBe(429);
  });

  it("con el tope alcanzado, la lista de campañas tampoco se puede leer sin fin, y borrar la cuenta sí se puede", async () => {
    const { app, get } = setup({ total: 0 });
    for (let n = 0; n < 50; n++) expect((await get("/api/campaigns")).status).not.toBe(429);
    expect((await get("/api/campaigns")).status).toBe(429);
    expect((await request(app).delete("/api/me").set("Cookie", SESSION).set("Origin", ORIGIN)).status).toBe(204);
  });

  it("a medianoche olvida lo de cada persona, aunque no lleguen pedidos", async () => {
    const { get } = setup({ person: COST, at: "2027-01-10T23:59:59.000Z" });
    expect((await get()).status).toBe(200);
    expect((await get()).status).toBe(429);
    // El reloj de la prueba sigue en el mismo día: solo pudo olvidarlo el temporizador.
    await vi.waitFor(async () => expect((await get()).status).toBe(200), { timeout: 3_000, interval: 200 });
  });

  it("varias lecturas a la vez no pasan el tope: cada una aparta lo suyo antes de empezar", async () => {
    const { get, release, reads } = setup({ person: 4_000_000 });
    const all = Array.from({ length: 6 }, () => get("/api/x/records").then((res) => res.status));
    await vi.waitFor(() => expect(reads()).toBe(2));
    // Las otras cuatro ya se rechazaron, con las dos primeras todavía en curso.
    const quick = await Promise.race([Promise.all(all), new Promise((done) => setTimeout(done, 300, "en curso"))]);
    expect(quick).toBe("en curso");
    release();
    expect((await Promise.all(all)).sort()).toEqual([200, 200, 429, 429, 429, 429]);
    // Al terminar se devuelve lo que sobró.
    expect((await get()).status).toBe(200);
  });

  it("si la base falla al guardar, lo contado no se pierde", async () => {
    const { base, usage, get, lines } = setup();
    await get();
    base.add.mockRejectedValueOnce(new Error("corte"));
    await usage.flush();
    expect(lines.join()).toContain("usage_not_saved");
    expect(base.days.get("2027-01-10")).toBe(0);
    await usage.flush();
    expect(base.days.get("2027-01-10")).toBe(COST);
  });

  it("si la base falla al leer el total, no atiende a ciegas y se recupera", async () => {
    const { base, get } = setup();
    base.add.mockRejectedValueOnce(new Error("corte"));
    expect((await get()).status).toBe(500);
    expect((await get()).status).toBe(200);
  });
});

it("los topes entran en la cuota mensual de 5 GB, incluso en un mes de 31 días", () => {
  expect(DAILY_BYTES.total * 31).toBeLessThan(3.5e9);
  expect(DAILY_BYTES.person * 10).toBeLessThanOrEqual(DAILY_BYTES.total);
});

describe("en la base", () => {
  const database = connect(inject("apiUrl"), createLogger({ write: () => undefined }));
  const admin = new pg.Pool({ connectionString: inject("adminUrl"), max: 1 });
  afterAll(() => Promise.all([database.close(), admin.end()]));
  beforeEach(() => admin.query("TRUNCATE daily_usage"));

  it("suma sin perder nada con varios guardados a la vez, y separa los días", async () => {
    const add = addUsage(database.db);
    await Promise.all(Array.from({ length: 10 }, () => add("2027-01-10", 1_000_000_000)));
    expect(await add("2027-01-10", 0)).toBe(10_000_000_000);
    expect(await add("2027-01-11", 5)).toBe(5);
  });
});
