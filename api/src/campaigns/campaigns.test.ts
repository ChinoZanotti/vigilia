import { systems } from "@vigilia/shared";
import { LIMITS, type Campaign, type PlaceRecord, type SavedRecord, type VisitedInput } from "@vigilia/shared/api";
import pg from "pg";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest";
import { createSessions } from "../auth/sessions.ts";
import { connect } from "../db/client.ts";
import { createLogger } from "../log.ts";
import { ORIGIN, testApp } from "../testing/app.ts";
import { createCampaigns } from "./service.ts";

const database = connect(inject("apiUrl"), createLogger({ write: () => undefined }));
const admin = new pg.Pool({ connectionString: inject("adminUrl"), max: 1 });
const sessions = createSessions(database);
const { app, logs } = testApp({ sessions, campaigns: createCampaigns(database), limits: { user: 10_000, client: 10_000 } });
const PLACE = "s04-1";
const OTHER_PLACE = "s04-2";

afterAll(() => Promise.all([database.close(), admin.end()]));
beforeEach(async () => {
  logs.length = 0;
  await admin.query("TRUNCATE users CASCADE");
});

type Method = "get" | "post" | "put" | "patch" | "delete";
interface Reply<T> {
  status: number;
  body: T & { error?: { code: string }; current?: PlaceRecord };
}

/** Una persona con sesión abierta. */
async function person(sub: string) {
  const token = await sessions.open(sub, null);
  const call = async <T = unknown>(method: Method, path: string, body?: object): Promise<Reply<T>> => {
    const req = request(app)[method](`/api/campaigns${path}`).set("Cookie", `__Host-session=${token}`).set("Origin", ORIGIN);
    return await (body ? req.send(body) : req);
  };
  const list = async () => (await call<{ campaigns: Campaign[] }>("get", "")).body.campaigns;
  const first = async () => (await list())[0]?.id ?? "";
  const records = async (id: string) => (await call<{ records: PlaceRecord[] }>("get", `/${id}/records`)).body.records;
  const note = (id: string, notes: string, notesVersion: number, place = PLACE) =>
    call<SavedRecord>("put", `/${id}/places/${place}/notes`, { notes, notesVersion });
  const visit = (id: string, visited: boolean, place = PLACE) =>
    call<SavedRecord>("put", `/${id}/places/${place}/visited`, { visited });
  const mark = (id: string, input: VisitedInput) => call<SavedRecord>("put", `/${id}/places/${PLACE}/visited`, input);
  return { call, list, first, records, note, visit, mark };
}

describe("campañas", () => {
  it("el primer ingreso crea Campaña 1 y los siguientes no la repiten", async () => {
    await Promise.all([person("a"), person("a")]);
    const a = await person("a");
    expect((await a.list()).map((c) => c.name)).toEqual(["Campaña 1"]);
  });

  it("crea, renombra y lista en orden de creación", async () => {
    const a = await person("a");
    const created = await a.call<Campaign>("post", "", { name: "  Con Ana  " });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(String), name: "Con Ana", createdAt: expect.stringMatching(/Z$/), visited: 0 });
    expect((await a.call("patch", `/${created.body.id}`, { name: "Con Ana y Luis" })).status).toBe(200);
    expect((await a.list()).map((c) => c.name)).toEqual(["Campaña 1", "Con Ana y Luis"]);
  });

  it("cuenta los visitados de cada campaña por separado, también al renombrar", async () => {
    const a = await person("a");
    const id = await a.first();
    await a.call("post", "", { name: "Dos" });
    await a.visit(id, true);
    await a.visit(id, true, OTHER_PLACE);
    await a.note(id, "solo nota", 0, "s04-3");
    expect((await a.list()).map((c) => c.visited)).toEqual([2, 0]);
    await a.visit(id, false);
    expect((await a.call<Campaign>("patch", `/${id}`, { name: "Uno" })).body).toMatchObject({ name: "Uno", visited: 1 });
  });

  it("deja el nombre en una línea y sin invisibles, para poder volver a escribirlo", async () => {
    const a = await person("a");
    const name = async (value: string) => (await a.call<Campaign>("post", "", { name: value })).body.name;
    expect(await name("Con\n\tAna\u200b  y\u202e Luis")).toBe("Con Ana y Luis");
    expect(await name("Tripulación 👨‍🚀")).toBe("Tripulación 👨‍🚀");
    for (const blank of ["\u200b\u200d", "\u3164", "\u2800", "\ufe0f"]) {
      expect((await a.call("post", "", { name: blank })).status).toBe(400);
    }
  });

  it("no pasa de 10 por usuario, ni con pedidos simultáneos, y no afecta a otros", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const replies = await Promise.all(Array.from({ length: 12 }, (_, n) => a.call("post", "", { name: `C${n}` })));
    expect(replies.filter((r) => r.status === 201)).toHaveLength(LIMITS.campaigns - 1);
    expect(replies.filter((r) => r.body.error?.code === "campaign_limit")).toHaveLength(3);
    expect(await a.list()).toHaveLength(LIMITS.campaigns);
    expect((await b.call("post", "", { name: "Otra" })).status).toBe(201);
  });

  it("borra una campaña con sus registros, pero nunca la última, ni con pedidos simultáneos", async () => {
    const a = await person("a");
    const first = await a.first();
    await a.visit(first, true);
    expect((await a.call("delete", `/${first}`)).body.error?.code).toBe("last_campaign");
    const second = (await a.call<Campaign>("post", "", { name: "Dos" })).body.id;
    const replies = await Promise.all([a.call("delete", `/${first}`), a.call("delete", `/${second}`)]);
    expect(replies.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(await a.list()).toHaveLength(1);
    await a.call("post", "", { name: "Tres" });
    await a.call("delete", `/${first}`);
    const { rows } = await admin.query("SELECT FROM place_records WHERE campaign_id = $1", [first]);
    expect(rows).toHaveLength(0);
  });
});

describe("visitados y notas", () => {
  it("marca y desmarca sin tocar la nota, y al revés", async () => {
    const a = await person("a");
    const id = await a.first();
    expect(await a.records(id)).toEqual([]);
    expect((await a.visit(id, true)).body).toEqual({ placeId: PLACE, visited: true, done: false, notesVersion: 0 });
    // Sin el texto: devolverlo permitiría gastar la cuota de salida con pedidos mínimos.
    expect((await a.note(id, "Señal débil", 0)).body).toEqual({ placeId: PLACE, visited: true, done: false, notesVersion: 1 });
    expect((await a.note(id, "Señal débil", 0)).body).toEqual({ placeId: PLACE, visited: true, done: false, notesVersion: 1 });
    expect((await a.visit(id, false)).body).toEqual({ placeId: PLACE, visited: false, done: false, notesVersion: 1 });
    expect(await a.records(id)).toEqual([{ placeId: PLACE, visited: false, done: false, notes: "Señal débil", notesVersion: 1 }]);
    await a.visit(id, true, OTHER_PLACE);
    expect((await a.records(id)).map((r) => r.placeId)).toEqual([PLACE, OTHER_PLACE]);
  });

  it("cada campaña lleva su propio registro", async () => {
    const a = await person("a");
    const second = (await a.call<Campaign>("post", "", { name: "Dos" })).body.id;
    await a.visit(await a.first(), true);
    expect(await a.records(second)).toEqual([]);
  });

  it("ante un conflicto no pisa la nota y devuelve la guardada", async () => {
    const a = await person("a");
    const id = await a.first();
    await a.note(id, "del celular", 0);
    const late = await a.note(id, "de la tablet", 0);
    expect(late.status).toBe(409);
    expect(late.body.error?.code).toBe("notes_conflict");
    expect(late.body.current).toMatchObject({ notes: "del celular", notesVersion: 1 });
    expect((await a.records(id))[0]?.notes).toBe("del celular");
    expect((await a.note(id, "las dos", 1)).body.notesVersion).toBe(2);
  });

  it("de dos notas simultáneas guarda una sola", async () => {
    const a = await person("a");
    const id = await a.first();
    const replies = await Promise.all([a.note(id, "una", 0), a.note(id, "otra", 0)]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("repetir un guardado que ya llegó no es un conflicto", async () => {
    const a = await person("a");
    const id = await a.first();
    await a.note(id, "igual", 0);
    expect(await a.note(id, "igual", 0)).toMatchObject({ status: 200, body: { notesVersion: 1 } });
  });

  it("acepta 5.000 caracteres de los que más ocupan y rechaza uno más", async () => {
    const a = await person("a");
    const id = await a.first();
    expect((await a.note(id, '"'.repeat(LIMITS.notes), 0)).status).toBe(200);
    expect((await a.note(id, "ñ".repeat(LIMITS.notes + 1), 1)).status).toBe(400);
  });

  it("quita caracteres de control y medios emojis, y reintentar no da conflicto", async () => {
    const a = await person("a");
    const id = await a.first();
    const dirty = "a\0b\u0007\n\t🚀\ud83d";
    expect((await a.note(id, dirty, 0)).status).toBe(200);
    expect((await a.records(id))[0]?.notes).toBe("ab\n\t🚀\ufffd");
    expect(await a.note(id, dirty, 0)).toMatchObject({ status: 200, body: { notesVersion: 1 } });
  });

  it("limita por hora la descarga de todas las notas, por usuario", async () => {
    const limited = testApp({ sessions, campaigns: createCampaigns(database), limits: { recordsPerHour: 1 } }).app;
    const get = (token: string, id: string) =>
      request(limited).get(`/api/campaigns/${id}/records`).set("Cookie", `__Host-session=${token}`);
    const [a, b] = [await sessions.open("a", null), await sessions.open("b", null)];
    const [idA, idB] = [await (await person("a")).first(), await (await person("b")).first()];
    expect((await get(a, idA)).status).toBe(200);
    const blocked = await get(a, idA);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.message).toContain("más tarde");
    expect((await get(b, idB)).status).toBe(200);
  });

  it("limita por hora lo que se guarda, por usuario, sin frenar la lectura", async () => {
    const limited = testApp({ sessions, campaigns: createCampaigns(database), limits: { writesPerHour: 2 } }).app;
    const [a, b] = [await sessions.open("a", null), await sessions.open("b", null)];
    const [idA, idB] = [await (await person("a")).first(), await (await person("b")).first()];
    const put = async (token: string, id: string, field: string, body: object) =>
      (
        await request(limited)
          .put(`/api/campaigns/${id}/places/${PLACE}/${field}`)
          .set("Cookie", `__Host-session=${token}`)
          .set("Origin", ORIGIN)
          .send(body)
      ).status;
    expect(await put(a, idA, "visited", { visited: true })).toBe(200);
    expect(await put(a, idA, "notes", { notes: "x", notesVersion: 0 })).toBe(200);
    expect(await put(a, idA, "visited", { visited: false })).toBe(429);
    const rename = await request(limited)
      .patch(`/api/campaigns/${idA}`)
      .set("Cookie", `__Host-session=${a}`)
      .set("Origin", ORIGIN)
      .send({ name: "Otra" });
    expect(rename.status).toBe(429);
    expect(await put(b, idB, "visited", { visited: true })).toBe(200);
    const read = await request(limited).get(`/api/campaigns/${idA}/records`).set("Cookie", `__Host-session=${a}`);
    expect(read.status).toBe(200);
  });

  it("no pasa de 500 kB por usuario sumando campañas, y siempre deja achicar", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const id = await a.first();
    const second = (await a.call<Campaign>("post", "", { name: "Dos" })).body.id;
    // 50 notas de 10.000 bytes: justo el tope.
    const places = systems.flatMap((s) => s.places.map((p) => p.id));
    await admin.query(
      `INSERT INTO place_records (campaign_id, place_id, notes, notes_version)
       SELECT $1, unnest($2::text[]), repeat('ñ', 5000), 1`,
      [id, places.slice(0, 50)],
    );
    expect((await a.note(second, "x", 0)).body.error?.code).toBe("notes_quota");
    expect((await a.visit(second, true)).status).toBe(200);
    expect((await b.note(await b.first(), "x", 0)).status).toBe(200);
    const [shrink] = await a.records(id);
    expect((await a.note(id, "ñ".repeat(10), 1, shrink?.placeId)).status).toBe(200);
    expect((await a.note(second, "x", 0)).status).toBe(200);
  });
});

describe("lo ajeno", () => {
  it("en cada ruta con id, otra persona recibe 404 y no cambia nada", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const id = await a.first();
    await b.call("post", "", { name: "Dos" });
    await a.visit(id, true);
    await a.note(id, "privada", 0);
    const before = [await a.list(), await a.records(id)];

    const attempts = [
      await b.call("get", `/${id}/records`),
      await b.call("patch", `/${id}`, { name: "Robada" }),
      await b.call("delete", `/${id}`),
      await b.visit(id, false),
      await b.note(id, "pisada", 1),
      await b.note(id, "pisada", 0),
      await b.note(id, "privada", 1),
      await b.visit(id, true, OTHER_PLACE),
    ];
    for (const { status, body } of attempts) {
      expect(status).toBe(404);
      expect(JSON.stringify(body)).not.toContain("privada");
    }
    expect([await a.list(), await a.records(id)]).toEqual(before);
    expect((await b.list()).map((c) => c.id)).not.toContain(id);
    // Quedan registrados, sin el contenido.
    expect(logs.filter((line) => line.includes("request_rejected"))).toHaveLength(attempts.length);
    expect(logs.join()).not.toMatch(/privada|pisada/);
  });

  it("lo inexistente y lo mal formado responden igual que lo ajeno", async () => {
    const a = await person("a");
    const id = await a.first();
    for (const bad of ["00000000-0000-4000-8000-000000000000", "1", "'; DROP TABLE users; --"]) {
      const path = encodeURIComponent(bad);
      expect((await a.call("get", `/${path}/records`)).status).toBe(404);
      expect((await a.call("patch", `/${path}`, { name: "x" })).status).toBe(404);
      expect((await a.call("delete", `/${path}`)).status).toBe(404);
      expect((await a.visit(path, true)).status).toBe(404);
      expect((await a.note(path, "x", 0)).status).toBe(404);
    }
    for (const place of ["s99-1", "__proto__", "s04-1%00"]) {
      expect((await a.visit(id, true, place)).status).toBe(404);
      expect((await a.note(id, "x", 0, place)).status).toBe(404);
    }
  });

  it("si la cuenta se borró, responde como sin sesión y no como una falla", async () => {
    const gone = "00000000-0000-4000-8000-000000000000";
    const { app: stale } = testApp({
      sessions: { ...sessions, find: () => Promise.resolve({ userId: gone, person: "p" }) },
      campaigns: createCampaigns(database),
    });
    const res = await request(stale).post("/api/campaigns").set("Origin", ORIGIN).set("Cookie", `__Host-session=${"a".repeat(43)}`).send({ name: "x" });
    expect(res.status).toBe(401);
  });

  it("sin sesión no se llega a ninguna ruta", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    for (const [method, path] of [
      ["get", ""],
      ["post", ""],
      ["patch", `/${id}`],
      ["delete", `/${id}`],
      ["get", `/${id}/records`],
      ["put", `/${id}/places/${PLACE}/visited`],
      ["put", `/${id}/places/${PLACE}/notes`],
    ] as const) {
      expect((await request(app)[method](`/api/campaigns${path}`).set("Origin", ORIGIN)).status).toBe(401);
    }
  });
});

it.each([
  ["post", "", undefined],
  ["post", "", { name: "   " }],
  ["post", "", { name: "x".repeat(LIMITS.campaignName + 1) }],
  ["post", "", { name: "\0" }],
  ["post", "", { name: "x", userId: "otro" }],
  ["patch", "/ID", { name: 1 }],
  ["put", `/ID/places/${PLACE}/visited`, { visited: "true" }],
  ["put", `/ID/places/${PLACE}/visited`, { visited: true, notes: "x" }],
  ["put", `/ID/places/${PLACE}/visited`, { done: true }],
  ["put", `/ID/places/${PLACE}/visited`, { visited: true, done: "true" }],
  ["put", `/ID/places/${PLACE}/visited`, { visited: true, done: null }],
  ["put", `/ID/places/${PLACE}/visited`, { visited: false, done: true }],
  ["put", `/ID/places/${PLACE}/notes`, { notes: "x" }],
  ["put", `/ID/places/${PLACE}/notes`, { notes: "x", notesVersion: -1 }],
  ["put", `/ID/places/${PLACE}/notes`, { notes: "x", notesVersion: 2 ** 31 }],
] as const)("rechaza con 400 una entrada inválida (%#)", async (method, path, body) => {
  const a = await person("a");
  const reply = await a.call(method, path.replace("ID", await a.first()), body);
  expect(reply.status).toBe(400);
  expect(logs.join()).not.toContain("unexpected_error");
});

describe("nada pendiente", () => {
  it("se marca, se conserva al repetir visitado y se puede reabrir", async () => {
    const a = await person("a");
    const id = await a.first();
    // Vale también sobre un lugar que no estaba visitado.
    expect((await a.mark(id, { visited: true, done: true })).body).toEqual({ placeId: PLACE, visited: true, done: true, notesVersion: 0 });
    expect((await a.mark(id, { visited: true, done: true })).body.done).toBe(true);
    // Lo que manda el front anterior.
    expect((await a.mark(id, { visited: true })).body.done).toBe(true);
    expect((await a.list())[0]?.visited).toBe(1);
    expect((await a.mark(id, { visited: true, done: false })).body).toMatchObject({ visited: true, done: false });
  });

  it("desmarcar visitado lo quita, no vuelve solo y la nota sigue", async () => {
    const a = await person("a");
    const id = await a.first();
    await a.note(id, "Hola", 0);
    await a.mark(id, { visited: true, done: true });
    expect((await a.mark(id, { visited: false })).body).toMatchObject({ visited: false, done: false });
    expect((await a.mark(id, { visited: true })).body).toMatchObject({ visited: true, done: false });
    expect(await a.records(id)).toEqual([{ placeId: PLACE, visited: true, done: false, notes: "Hola", notesVersion: 1 }]);
  });

  it("guardar una nota no lo toca, y el conflicto lo informa", async () => {
    const a = await person("a");
    const id = await a.first();
    await a.mark(id, { visited: true, done: true });
    expect((await a.note(id, "Hola", 0)).body.done).toBe(true);
    expect((await a.note(id, "Otra", 0)).body.current).toMatchObject({ notes: "Hola", done: true });
  });

  it("si una API anterior desmarcó visitado, no se informa ni revive", async () => {
    const a = await person("a");
    const id = await a.first();
    await admin.query("INSERT INTO place_records (campaign_id, place_id, visited, done) VALUES ($1, $2, false, true)", [id, PLACE]);
    expect((await a.records(id))[0]).toMatchObject({ visited: false, done: false });
    expect((await a.mark(id, { visited: true })).body).toMatchObject({ visited: true, done: false });
  });

  it("con pedidos simultáneos nunca queda sin visitado ni se pierde la nota", async () => {
    const a = await person("a");
    const id = await a.first();
    for (let i = 0; i < 10; i++) {
      await Promise.all([a.mark(id, { visited: true, done: true }), a.mark(id, { visited: false }), a.note(id, `Nota ${i}`, i)]);
      const { rows } = await admin.query<{ ok: boolean; notes: string }>("SELECT (visited OR NOT done) AS ok, notes FROM place_records");
      expect(rows).toEqual([{ ok: true, notes: `Nota ${i}` }]);
    }
  });

  it("otra persona no puede marcarlo, reabrirlo ni desmarcarlo", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const id = await a.first();
    await a.mark(id, { visited: true, done: true });
    for (const input of [{ visited: true, done: true }, { visited: true, done: false }, { visited: false }]) {
      expect((await b.mark(id, input)).status).toBe(404);
    }
    expect((await a.records(id))[0]).toMatchObject({ visited: true, done: true });
  });
});
