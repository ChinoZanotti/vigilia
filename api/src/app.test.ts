import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { readEnv } from "./env.ts";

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

describe("variables de entorno", () => {
  it("usa valores por defecto y rechaza los inválidos sin mostrarlos", () => {
    expect(readEnv({})).toEqual({ HOST: "127.0.0.1", PORT: 3000 });
    expect(() => readEnv({ PORT: "abc-privado" })).toThrow(/^Variables de entorno inválidas: PORT$/);
  });
});
