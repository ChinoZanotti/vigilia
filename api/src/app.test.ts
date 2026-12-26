import request from "supertest";
import { describe, expect, it } from "vitest";
import { ORIGIN, SESSION, signedIn, testApp } from "./testing/app.ts";

describe("respuestas", () => {
  it("responde salud sin permitir caché ni revelar Express", async () => {
    const res = await request(testApp().app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers).not.toHaveProperty("x-powered-by");
    expect(res.headers).not.toHaveProperty("access-control-allow-origin");
  });

  it("devuelve 404 con la forma única de error", async () => {
    const res = await request(testApp({ sessions: signedIn }).app).get("/api/nada").set("Cookie", SESSION);
    expect(res.status).toBe(404);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      error: { code: "not_found", message: expect.any(String), requestId: expect.stringMatching(/^[\da-f-]{36}$/) },
    });
  });

  it("rechaza JSON roto y cuerpos de más de 32 kB sin detalles internos", async () => {
    const { app } = testApp();
    const broken = await request(app).post("/api/x").set("Origin", ORIGIN).type("json").send("{");
    expect(broken.status).toBe(400);
    expect(broken.body.error.message).toBe("La petición no es válida.");
    const large = await request(app).post("/api/x").set("Origin", ORIGIN).send({ a: "x".repeat(33_000) });
    expect(large.status).toBe(413);
  });

  it("rechaza con 400 una ruta mal codificada", async () => {
    const { app } = testApp({ sessions: signedIn, register: (a) => a.get("/api/x/:id", (_req, res) => void res.json({})) });
    expect((await request(app).get("/api/x/%FF").set("Cookie", SESSION)).status).toBe(400);
  });

  it.each([
    ["un error inesperado", new Error("clave secreta")],
    ["un 401 de otro servicio", Object.assign(new Error("clave secreta"), { status: 401 })],
    ["un error de la base", new Error("insert secreta", { cause: Object.assign(new Error("secreta"), { code: "23505" }) })],
  ])("trata %s como falla propia y no muestra el detalle", async (_name, error) => {
    const { app, logs } = testApp({
      sessions: signedIn,
      register: (a) =>
        a.get("/api/falla", () => {
          throw error;
        }),
    });
    const res = await request(app).get("/api/falla").set("Cookie", SESSION);
    expect(res.status).toBe(500);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain(res.body.error.requestId);
    expect(JSON.stringify(res.body) + logs.join()).not.toContain("secreta");
    if (error.cause) expect(logs[0]).toContain("23505");
  });
});

it("si falla con la respuesta empezada, corta la conexión y registra sin el detalle", async () => {
  const { app, logs } = testApp({
    sessions: signedIn,
    register: (a) =>
      a.get("/api/falla", (_req, res) => {
        res.write("parte");
        throw new Error("nota secreta");
      }),
  });
  await expect(request(app).get("/api/falla").set("Cookie", SESSION)).rejects.toThrow();
  expect(logs).toHaveLength(1);
  expect(logs[0]).not.toContain("secreta");
});

describe("sesión obligatoria", () => {
  it("responde 401 sin sesión en cualquier ruta que no sea pública, exista o no", async () => {
    const { app, logs } = testApp();
    for (const path of ["/api/me", "/api/nada", "/api/auth/nada"]) {
      expect((await request(app).get(path)).status).toBe(401);
    }
    expect(logs).toEqual([]);
  });

  it("borra la cookie de una sesión que ya no vale y lo registra sin el token", async () => {
    const { app, logs } = testApp();
    const res = await request(app).get("/api/me").set("Cookie", SESSION);
    expect(res.status).toBe(401);
    expect(res.headers["set-cookie"]?.[0]).toMatch(/^__Host-session=; .*Expires=Thu, 01 Jan 1970/);
    expect(logs.join()).toContain("session_rejected");
    expect(logs.join()).not.toContain("a".repeat(43));
  });
});

describe("origen de las peticiones que modifican", () => {
  const path = "/api/auth/logout";
  it.each([
    ["sin Origin", {}],
    ["de otro sitio", { Origin: "https://malo.example" }],
    ["con Origin null", { Origin: "null" }],
    ["de un subdominio parecido", { Origin: `${ORIGIN}.malo.example` }],
  ])("rechaza una petición %s", async (_name, headers) => {
    const { app, logs } = testApp();
    expect((await request(app).post(path).set(headers)).status).toBe(403);
    expect(logs.join()).toContain("origin_rejected");
  });

  it("acepta la nuestra y exige JSON si lleva cuerpo", async () => {
    const { app } = testApp();
    expect((await request(app).post(path).set("Origin", ORIGIN)).status).toBe(204);
    expect((await request(app).post(path).set("Origin", ORIGIN).type("form").send("a=1")).status).toBe(415);
    expect((await request(app).post(path).set("Origin", ORIGIN).type("text").send("{}")).status).toBe(415);
  });
});

describe("límites de uso", () => {
  // Tres saltos, como en Render: el cliente es el tercero desde el final.
  const from = (ip: string, forged = "") => ({ "X-Forwarded-For": `${forged}${ip}, 10.0.0.2, 10.0.0.1` });

  it("frena por IP real aunque se falsifique la cabecera, sin afectar a otras ni a salud", async () => {
    const { app, logs } = testApp({ limits: { ip: 2 } });
    const get = (headers: Record<string, string>) => request(app).get("/api/me").set(headers);
    expect((await get(from("198.51.100.1", "203.0.113.1, "))).status).toBe(401);
    expect((await get(from("198.51.100.1", "203.0.113.2, "))).status).toBe(401);
    const blocked = await get(from("198.51.100.1", "203.0.113.3, "));
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("rate_limited");
    expect(blocked.headers["cache-control"]).toBe("no-store");
    expect(logs.join()).not.toContain("198.51.100.1");
    expect((await get(from("198.51.100.2"))).status).toBe(401);
    expect((await request(app).get("/api/health").set(from("198.51.100.1"))).status).toBe(200);
  });

  it("por el front, quien abusa del login no deja afuera a otros detrás del mismo proxy", async () => {
    const { app } = testApp({ limits: { loginClient: 1, login: 3 } });
    // Seis saltos, como llega desde el front.
    const login = (ip: string, forged = "") =>
      request(app).get("/api/auth/google").set("X-Forwarded-For", `${forged}${ip}, 172.68.0.1, 172.68.0.1, 74.220.0.1, 10.0.0.2, 10.0.0.1`);
    const back = async (ip: string, forged?: string) => (await login(ip, forged)).headers.location;
    expect(await back("198.51.100.1")).toBe("/acceso?error=fallo");
    for (let n = 0; n < 5; n++) expect(await back("198.51.100.1", `203.0.113.${n}, `)).toBe("/acceso?error=espera");
    expect(await back("198.51.100.2")).toBe("/acceso?error=fallo");
  });

  it("frena el login sin frenar el resto", async () => {
    const { app } = testApp({ limits: { login: 1 } });
    await request(app).get("/api/auth/google");
    expect((await request(app).get("/api/auth/google")).headers.location).toBe("/acceso?error=espera");
    expect((await request(app).get("/api/me")).status).toBe(401);
  });

  it("frena por usuario aunque cambie de IP", async () => {
    const { app } = testApp({ sessions: signedIn, limits: { user: 1 } });
    const get = (ip: string) => request(app).get("/api/me").set("Cookie", SESSION).set(from(ip));
    expect((await get("198.51.100.1")).status).toBe(200);
    expect((await get("198.51.100.2")).status).toBe(429);
  });
});
