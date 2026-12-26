import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { readEnv } from "./env.ts";
import { registerProbe } from "./probe.ts";

afterEach(() => vi.restoreAllMocks());

describe("API", () => {
  it("responde salud sin permitir caché ni revelar Express", async () => {
    const res = await request(createApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers).not.toHaveProperty("x-powered-by");
    expect(res.headers).not.toHaveProperty("access-control-allow-origin");
  });

  it("devuelve 404 con la forma única de error", async () => {
    const res = await request(createApp()).get("/api/nada");
    expect(res.status).toBe(404);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      error: { code: "not_found", message: expect.any(String), requestId: expect.stringMatching(/^[\da-f-]{36}$/) },
    });
  });

  it("rechaza JSON roto y cuerpos de más de 32 kB sin detalles internos", async () => {
    const roto = await request(createApp()).post("/api/x").type("json").send("{");
    expect(roto.status).toBe(400);
    expect(roto.body.error.message).toBe("La petición no es válida.");
    const grande = await request(createApp()).post("/api/x").send({ a: "x".repeat(33_000) });
    expect(grande.status).toBe(413);
  });

  it("rechaza con 400 una ruta mal codificada", async () => {
    const app = createApp((a) => {
      a.get("/api/x/:id", (_req, res) => {
        res.json({});
      });
    });
    expect((await request(app).get("/api/x/%FF")).status).toBe(400);
  });

  it("trata como falla propia, y registra, un 401 de otro servicio", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const app = createApp((a) => {
      a.get("/api/falla", () => {
        throw Object.assign(new Error("x"), { status: 401 });
      });
    });
    expect((await request(app).get("/api/falla")).status).toBe(500);
    expect(log).toHaveBeenCalledOnce();
  });

  it("oculta el detalle de un error inesperado en la respuesta y en el log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const app = createApp((a) => {
      a.get("/api/falla", () => {
        throw new Error("clave secreta");
      });
    });
    const res = await request(app).get("/api/falla");
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("secreta");
    expect(log).toHaveBeenCalledOnce();
    expect(String(log.mock.calls[0]?.[0])).toContain(res.body.error.requestId);
    expect(String(log.mock.calls[0]?.[0])).not.toContain("secreta");
  });
});

describe("rutas de la prueba técnica", () => {
  it("no existen si no se activan", async () => {
    expect((await request(createApp()).get("/api/probe/ip")).status).toBe(404);
  });

  it("redirigen con una cookie segura y dicen si volvió, sin mostrar su valor", async () => {
    const app = createApp(registerProbe);
    const res = await request(app).get("/api/probe/redirect");
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/?probe=ok");
    expect(res.headers["set-cookie"]?.[0]).toMatch(/^__Host-probe=1; .*Path=\/; .*HttpOnly; Secure; SameSite=Lax$/);
    const echo = await request(app).put("/api/probe/echo").set("Cookie", "__Host-probe=1").send({ a: 1 });
    expect(echo.body).toMatchObject({ method: "PUT", body: { a: 1 }, cookie: true });
  });
});

describe("medición de saltos", () => {
  it("coincide con lo que Express toma como IP para cada cantidad de saltos", async () => {
    for (const n of [0, 1, 2]) {
      const app = createApp((a) => {
        a.set("trust proxy", n);
        a.get("/api/ip", (req, res) => {
          res.json(req.ip);
        });
        registerProbe(a);
      });
      const headers = { "X-Forwarded-For": "203.0.113.7, 198.51.100.2" };
      const { hops } = (await request(app).get("/api/probe/ip").set(headers)).body;
      expect((await request(app).get("/api/ip").set(headers)).body).toBe(hops[n]);
    }
  });
});

describe("variables de entorno", () => {
  it("usa valores por defecto y rechaza los inválidos sin mostrarlos", () => {
    expect(readEnv({})).toEqual({ HOST: "127.0.0.1", PORT: 3000, PROBE: false });
    expect(() => readEnv({ PORT: "abc-privado" })).toThrow(/^Variables de entorno inválidas: PORT$/);
  });
});
