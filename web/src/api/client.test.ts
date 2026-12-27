import { afterEach, describe, expect, it, vi } from "vitest";
import { request, RequestFailure, shouldRetry } from "./client.ts";

const answer = (body: string, status: number, type: string) =>
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(body, { status, headers: { "content-type": type } })));
const failure = () => request("/api/x").then(() => null, (error: unknown) => error as RequestFailure);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("pedidos a la API", () => {
  it("devuelve el JSON", async () => {
    answer('{"status":"ok"}', 200, "application/json; charset=utf-8");
    expect(await request("/api/health")).toEqual({ status: "ok" });
  });

  it("manda el cuerpo en JSON y acepta una respuesta vacía", async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetch);
    expect(await request("/api/x", { method: "PUT", body: { visited: true } })).toBeUndefined();
    expect(fetch).toHaveBeenCalledWith(
      "/api/x",
      expect.objectContaining({ method: "PUT", body: '{"visited":true}', headers: { "Content-Type": "application/json" } }),
    );
  });

  it("conserva el código y el mensaje de la API", async () => {
    answer('{"error":{"code":"rate_limited","message":"Esperá.","requestId":"1"}}', 429, "application/json");
    expect(await failure()).toMatchObject({ code: "rate_limited", status: 429, message: "Esperá." });
  });

  it.each([
    ["HTML con 200", "<html></html>", 200, "text/html"],
    ["502", "Bad Gateway", 502, "text/plain"],
    ["503 en JSON", '{"error":{"code":"internal","message":"","requestId":""}}', 503, "application/json"],
  ])("trata como servidor dormido: %s", async (_name, body, status, type) => {
    answer(body, status, type);
    expect(await failure()).toMatchObject({ code: null });
  });

  it("un cuerpo cortado no es servidor dormido: la API ya contestó", async () => {
    answer("{", 200, "application/json");
    expect(await failure()).toMatchObject({ code: "internal", status: 500 });
  });

  it("no reintenta un 4xx que no viene de la API", async () => {
    answer("<html></html>", 429, "text/html");
    const error = await failure();
    expect(error && shouldRetry(0, error)).toBe(false);
  });

  it("trata como servidor dormido un corte de red", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    expect(await failure()).toMatchObject({ code: null });
  });

  it("deja pasar una cancelación propia", async () => {
    vi.stubGlobal("fetch", (_path: string, { signal }: RequestInit) => Promise.reject(signal?.reason as Error));
    const signal = AbortSignal.abort();
    await expect(request("/api/x", { signal })).rejects.toBe(signal.reason);
  });

  it("funciona en navegadores sin AbortSignal.any ni AbortSignal.timeout", async () => {
    vi.stubGlobal("AbortSignal", undefined);
    answer('{"status":"ok"}', 200, "application/json");
    expect(await request("/api/health", { signal: new AbortController().signal })).toEqual({ status: "ok" });
  });

  it("corta un pedido en curso al cancelarlo, o si tarda demasiado", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (_path: string, { signal }: RequestInit) =>
      new Promise((_done, fail) => signal?.addEventListener("abort", () => fail(signal.reason as Error))),
    );
    const own = new AbortController();
    const cancelled = expect(request("/api/x", { signal: own.signal })).rejects.toBe("cambió de pantalla");
    own.abort("cambió de pantalla");
    await cancelled;
    const late = expect(request("/api/x", { signal: new AbortController().signal })).rejects.toMatchObject({ code: null });
    await vi.advanceTimersByTimeAsync(70_000);
    await late;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reintenta con el servidor dormido, poco ante un 500 y nunca ante un 4xx", () => {
    expect(shouldRetry(10, new RequestFailure(null, 503, ""))).toBe(true);
    expect(shouldRetry(15, new RequestFailure(null, 503, ""))).toBe(false);
    expect(shouldRetry(1, new RequestFailure("internal", 500, ""))).toBe(true);
    expect(shouldRetry(2, new RequestFailure("internal", 500, ""))).toBe(false);
    expect(shouldRetry(0, new RequestFailure("unauthenticated", 401, ""))).toBe(false);
    expect(shouldRetry(0, new RequestFailure("rate_limited", 429, ""))).toBe(false);
  });
});
