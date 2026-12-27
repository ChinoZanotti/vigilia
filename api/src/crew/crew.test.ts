import { randomUUID } from "node:crypto";
import { LIMITS, type AbilityPriority, type Campaign, type CrewInput, type CrewMember } from "@vigilia/shared/api";
import pg from "pg";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest";
import { createSessions } from "../auth/sessions.ts";
import { createCampaigns } from "../campaigns/service.ts";
import { connect } from "../db/client.ts";
import { AppError } from "../http/errors.ts";
import { createLogger } from "../log.ts";
import { ORIGIN, testApp } from "../testing/app.ts";
import { createCrew } from "./service.ts";

const database = connect(inject("apiUrl"), createLogger({ write: () => undefined }));
const admin = new pg.Pool({ connectionString: inject("adminUrl"), max: 1 });
const sessions = createSessions(database);
const parts = { sessions, campaigns: createCampaigns(database), crew: createCrew(database) };
const { app, logs } = testApp({ ...parts, limits: { user: 10_000, client: 10_000 } });

afterAll(() => Promise.all([database.close(), admin.end()]));
beforeEach(async () => {
  logs.length = 0;
  await admin.query("TRUNCATE users CASCADE");
});

type Method = "get" | "post" | "put" | "patch" | "delete";
interface Reply<T> {
  status: number;
  body: T & { error?: { code: string } };
}
const input = (change: Partial<CrewInput> = {}): CrewInput => ({ id: randomUUID(), abilityId: "h03", section: "science", rank: 1, ...change });

/** Una persona con sesión abierta y su primera campaña. */
async function person(sub: string) {
  const token = await sessions.open(sub, null);
  const call = async <T = unknown>(method: Method, path: string, body?: object): Promise<Reply<T>> => {
    const req = request(app)[method](`/api${path}`).set("Cookie", `__Host-session=${token}`).set("Origin", ORIGIN);
    return await (body ? req.send(body) : req);
  };
  const id = (await call<{ campaigns: Campaign[] }>("get", "/campaigns")).body.campaigns[0]?.id ?? "";
  const crew = async (campaign = id) => (await call<{ crew: CrewMember[] }>("get", `/campaigns/${campaign}/crew`)).body.crew;
  const add = (member: CrewInput, campaign = id) => call<CrewMember>("post", `/campaigns/${campaign}/crew`, member);
  const change = (member: string, body: object, campaign = id) => call<CrewMember>("patch", `/campaigns/${campaign}/crew/${member}`, body);
  const remove = (member: string, campaign = id) => call("delete", `/campaigns/${campaign}/crew/${member}`);
  const priorities = async (campaign = id) =>
    (await call<{ priorities: AbilityPriority[] }>("get", `/campaigns/${campaign}/priorities`)).body.priorities;
  const prefer = (ability: string, priority: unknown, campaign = id) => call("put", `/campaigns/${campaign}/priorities/${ability}`, { priority });
  return { call, id, crew, add, change, remove, priorities, prefer };
}
/** Llena la campaña sin pasar por la API. */
const fill = (campaign: string, total: number) =>
  admin.query(
    `INSERT INTO crew_members (campaign_id, id, ability_id, section, rank)
     SELECT $1, gen_random_uuid(), 'h01', 'recon', 1 FROM generate_series(1, $2::int)`,
    [campaign, total],
  );

describe("tripulantes", () => {
  it("recluta, lista en orden, cambia y quita", async () => {
    const a = await person("a");
    expect(await a.crew()).toEqual([]);
    const [one, two] = [input(), input({ abilityId: "h01", section: "recon", rank: 2 })];
    expect(await a.add(one)).toMatchObject({ status: 201, body: one });
    expect((await a.add(two)).status).toBe(201);
    expect(await a.crew()).toEqual([one, two]);
    // Cada campo por separado: lo que no se manda queda como estaba.
    expect((await a.change(one.id, { rank: 3 })).body).toEqual({ ...one, rank: 3 });
    expect((await a.change(one.id, { section: "security" })).body).toEqual({ ...one, rank: 3, section: "security" });
    expect((await a.remove(one.id)).status).toBe(204);
    expect(await a.crew()).toEqual([two]);
  });

  it("dos iguales son dos tripulantes, y cada campaña lleva los suyos", async () => {
    const a = await person("a");
    const second = (await a.call<Campaign>("post", "/campaigns", { name: "Dos" })).body.id;
    await a.add(input());
    await a.add(input());
    expect(await a.crew()).toHaveLength(2);
    expect(await a.crew(second)).toEqual([]);
  });

  it("repetir un alta no duplica ni pisa lo que cambió después, en serie o a la vez", async () => {
    const a = await person("a");
    const member = input();
    const replies = await Promise.all(Array.from({ length: 5 }, () => a.add(member)));
    expect(replies.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 201]);
    await a.change(member.id, { rank: 2 });
    expect(await a.add(member)).toMatchObject({ status: 200, body: { rank: 2 } });
    expect(await a.crew()).toEqual([{ ...member, rank: 2 }]);
  });

  it("cambiar uno que ya no está no lo revive; volver a darlo de alta, sí: es Deshacer", async () => {
    const a = await person("a");
    const member = input();
    await a.add(member);
    await a.remove(member.id);
    expect((await a.change(member.id, { rank: 2 })).status).toBe(404);
    expect((await a.remove(member.id)).status).toBe(404);
    expect(await a.crew()).toEqual([]);
    expect((await a.add(member)).status).toBe(201);
    expect(await a.crew()).toEqual([member]);
  });

  it("no pasa del tope por campaña ni con pedidos a la vez, y reintentar la última no falla", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const second = (await a.call<Campaign>("post", "/campaigns", { name: "Dos" })).body.id;
    await fill(a.id, LIMITS.crew - 1);
    const members = Array.from({ length: 4 }, () => input());
    const replies = await Promise.all(members.map((member) => a.add(member)));
    expect(replies.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(replies.find((r) => r.status === 409)?.body.error?.code).toBe("crew_limit");
    expect(await a.crew()).toHaveLength(LIMITS.crew);
    const last = members[replies.findIndex((r) => r.status === 201)];
    expect(last && (await a.add(last)).status).toBe(200);
    expect((await a.add(input(), second)).status).toBe(201);
    expect((await b.add(input())).status).toBe(201);
  });

  it("el mismo id en dos campañas de una persona son dos tripulantes", async () => {
    const a = await person("a");
    const second = (await a.call<Campaign>("post", "/campaigns", { name: "Dos" })).body.id;
    const member = input();
    await a.add(member);
    await a.add(member, second);
    await a.change(member.id, { rank: 3 }, second);
    expect(await a.crew()).toEqual([member]);
    await a.remove(member.id);
    expect(await a.crew(second)).toEqual([{ ...member, rank: 3 }]);
  });

  it("borrar la campaña con guardados a la vez no falla ni deja restos", async () => {
    const a = await person("a");
    const userId = (await a.call<{ id: string }>("get", "/me")).body.id;
    const rejected = (error: unknown) => {
      if (!(error instanceof AppError)) throw error;
    };
    for (let i = 0; i < 10; i++) {
      const id = (await a.call<Campaign>("post", "/campaigns", { name: `C${i}` })).body.id;
      const members = Array.from({ length: 3 }, () => input());
      for (const member of members) await a.add(member, id);
      const [one, two] = members.map((member) => member.id);
      await Promise.all([
        parts.campaigns.remove(userId, id),
        parts.crew.add(userId, id, input()).catch(rejected),
        parts.crew.change(userId, id, one ?? "", { rank: 3 }).catch(rejected),
        parts.crew.remove(userId, id, two ?? "").catch(rejected),
      ]);
      expect((await admin.query("SELECT FROM crew_members WHERE campaign_id = $1", [id])).rows).toHaveLength(0);
    }
  });

  it("se borran con su campaña", async () => {
    const a = await person("a");
    await a.call("post", "/campaigns", { name: "Dos" });
    await a.add(input());
    expect((await a.call("delete", `/campaigns/${a.id}`)).status).toBe(204);
    expect((await admin.query("SELECT FROM crew_members")).rows).toHaveLength(0);
  });
});

describe("prioridades", () => {
  it("se ponen, se cambian y se quitan, y valen para toda la cuenta", async () => {
    const a = await person("a");
    expect(await a.priorities()).toEqual([]);
    expect((await a.prefer("h03", "wanted")).status).toBe(204);
    expect((await a.prefer("h01", "useful")).status).toBe(204);
    expect((await a.prefer("h03", "unwanted")).status).toBe(204);
    expect(await a.priorities()).toEqual([
      { abilityId: "h01", priority: "useful" },
      { abilityId: "h03", priority: "unwanted" },
    ]);
    expect((await a.prefer("h03", null)).status).toBe(204);
    // Repetirlo no es un error: el pedido pudo llegar y perderse la respuesta.
    expect((await a.prefer("h03", null)).status).toBe(204);
    expect(await a.priorities()).toEqual([{ abilityId: "h01", priority: "useful" }]);
    const second = (await a.call<Campaign>("post", "/campaigns", { name: "Dos" })).body.id;
    expect(await a.priorities(second)).toEqual([{ abilityId: "h01", priority: "useful" }]);
  });

  it("dos a la vez dejan una sola", async () => {
    const a = await person("a");
    const replies = await Promise.all([a.prefer("h01", "wanted"), a.prefer("h01", "useful"), a.prefer("h01", "wanted")]);
    expect(replies.map((r) => r.status)).toEqual([204, 204, 204]);
    expect(await a.priorities()).toHaveLength(1);
  });

  it("cada persona ve y cambia solo las suyas", async () => {
    const [a, b] = [await person("a"), await person("b")];
    await a.prefer("h01", "wanted");
    expect(await b.priorities()).toEqual([]);
    await b.prefer("h01", "unwanted");
    await b.prefer("h01", null);
    expect(await a.priorities()).toEqual([{ abilityId: "h01", priority: "wanted" }]);
  });
});

it("la base también rechaza lo que no existe en el juego", async () => {
  const a = await person("a");
  const crew = (section: string, rank: number) =>
    admin.query("INSERT INTO crew_members (campaign_id, id, ability_id, section, rank) VALUES ($1, gen_random_uuid(), 'h01', $2, $3)", [a.id, section, rank]);
  await expect(crew("cocina", 1)).rejects.toMatchObject({ code: "23514" });
  await expect(crew("recon", 0)).rejects.toMatchObject({ code: "23514" });
  await expect(crew("recon", 4)).rejects.toMatchObject({ code: "23514" });
  await expect(
    admin.query("INSERT INTO ability_priorities (user_id, ability_id, priority) SELECT id, 'h01', 'S' FROM users"),
  ).rejects.toMatchObject({ code: "23514" });
});

describe("lo ajeno", () => {
  it("en cada ruta con id, otra persona recibe 404 y no cambia nada", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const [member, own] = [input(), input()];
    await a.add(member);
    await b.add(own);
    await a.prefer("h01", "wanted");
    const attempts = [
      await b.call("get", `/campaigns/${a.id}/priorities`),
      await b.prefer("h01", "unwanted", a.id),
      await b.prefer("h01", null, a.id),
      await b.call("get", `/campaigns/${a.id}/crew`),
      await b.add(input(), a.id),
      await b.add(member, a.id),
      await b.change(member.id, { rank: 3 }, a.id),
      await b.remove(member.id, a.id),
      // Mezclando: tripulante ajeno en campaña propia y propio en campaña ajena.
      await b.change(member.id, { rank: 3 }),
      await b.remove(member.id),
      await b.change(own.id, { rank: 3 }, a.id),
      await b.remove(own.id, a.id),
    ];
    expect(attempts.map((r) => r.status)).toEqual(attempts.map(() => 404));
    expect([await a.priorities(), await b.priorities()]).toEqual([[{ abilityId: "h01", priority: "wanted" }], []]);
    expect(await a.crew()).toEqual([member]);
    expect(await b.crew()).toEqual([own]);
  });

  it("usar el id de un tripulante ajeno crea uno propio, sin tocar ni revelar el otro", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const member = input();
    await a.add(member);
    const copy = { ...member, section: "recon", rank: 3 } as const;
    expect(await b.add(copy)).toMatchObject({ status: 201, body: copy });
    await b.change(member.id, { rank: 2 });
    await b.remove(member.id);
    expect(await a.crew()).toEqual([member]);
  });

  it("lo inexistente y lo mal formado responden igual que lo ajeno", async () => {
    const a = await person("a");
    for (const bad of ["00000000-0000-4000-8000-000000000000", "1", "'; DROP TABLE users; --"].map(encodeURIComponent)) {
      expect((await a.call("get", `/campaigns/${bad}/crew`)).status).toBe(404);
      expect((await a.add(input(), bad)).status).toBe(404);
      expect((await a.change(bad, { rank: 2 })).status).toBe(404);
      expect((await a.remove(bad)).status).toBe(404);
    }
    for (const ability of ["h99", "__proto__", "h01%00"]) expect((await a.prefer(ability, "wanted")).status).toBe(404);
  });

  it("sin sesión no se llega a ninguna ruta, y desde otro origen no se cambia nada", async () => {
    const a = await person("a");
    const member = input();
    await a.add(member);
    const token = await sessions.open("a", null);
    for (const [method, path, body] of [
      ["get", `/campaigns/${a.id}/crew`, undefined],
      ["post", `/campaigns/${a.id}/crew`, input()],
      ["patch", `/campaigns/${a.id}/crew/${member.id}`, { rank: 3 }],
      ["delete", `/campaigns/${a.id}/crew/${member.id}`, undefined],
      ["get", `/campaigns/${a.id}/priorities`, undefined],
      ["put", `/campaigns/${a.id}/priorities/h01`, { priority: "wanted" }],
    ] as const) {
      expect((await request(app)[method](`/api${path}`).set("Origin", ORIGIN).send(body)).status).toBe(401);
      if (method === "get") continue;
      const foreign = request(app)[method](`/api${path}`).set("Origin", "https://otro.example").set("Cookie", `__Host-session=${token}`);
      expect((await foreign.send(body)).status).toBe(403);
    }
    expect(await a.crew()).toEqual([member]);
    expect(await a.priorities()).toEqual([]);
  });

  it("si la cuenta se borró, responde como sin sesión y no como una falla", async () => {
    const gone = "00000000-0000-4000-8000-000000000000";
    const { app: stale } = testApp({ ...parts, sessions: { ...sessions, find: () => Promise.resolve({ userId: gone, person: "p" }) } });
    const send = (method: "post" | "put", path: string, body: object) =>
      request(stale)[method](`/api${path}`).set("Origin", ORIGIN).set("Cookie", `__Host-session=${"a".repeat(43)}`).send(body);
    expect((await send("post", `/campaigns/${gone}/crew`, input())).status).toBe(401);
    expect((await send("put", `/campaigns/${gone}/priorities/h01`, { priority: "wanted" })).status).toBe(401);
  });
});

it.each([
  ["post", "/campaigns/ID/crew", undefined],
  ["post", "/campaigns/ID/crew", { ...input(), id: "1" }],
  ["post", "/campaigns/ID/crew", { ...input(), abilityId: "h99" }],
  ["post", "/campaigns/ID/crew", { ...input(), abilityId: "__proto__" }],
  ["post", "/campaigns/ID/crew", { ...input(), section: "cocina" }],
  ["post", "/campaigns/ID/crew", { ...input(), rank: 0 }],
  ["post", "/campaigns/ID/crew", { ...input(), rank: 4 }],
  ["post", "/campaigns/ID/crew", { ...input(), rank: 1.5 }],
  ["post", "/campaigns/ID/crew", { ...input(), rank: "1" }],
  ["post", "/campaigns/ID/crew", { ...input(), name: "Riku" }],
  ["post", "/campaigns/ID/crew", { ...input(), campaignId: "otra" }],
  ["patch", "/campaigns/ID/crew/MEMBER", {}],
  ["patch", "/campaigns/ID/crew/MEMBER", { rank: null }],
  ["patch", "/campaigns/ID/crew/MEMBER", { rank: 2, abilityId: "h01" }],
  ["put", "/campaigns/ID/priorities/h01", {}],
  ["put", "/campaigns/ID/priorities/h01", { priority: "S" }],
  ["put", "/campaigns/ID/priorities/h01", { priority: "wanted", userId: "otro" }],
] as const)("rechaza con 400 una entrada inválida (%#)", async (method, path, body) => {
  const a = await person("a");
  const member = input();
  await a.add(member);
  const reply = await a.call(method, path.replace("ID", a.id).replace("MEMBER", member.id), body);
  expect(reply.status).toBe(400);
  expect(await a.crew()).toEqual([member]);
  expect(logs.join()).not.toContain("unexpected_error");
});
