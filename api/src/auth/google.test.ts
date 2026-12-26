import { exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Sessions } from "./sessions.ts";
import { CLIENT_ID, ORIGIN, SESSION, testApp } from "../testing/app.ts";

const ISSUER = "https://accounts.google.com";
const keys = await generateKeyPair("RS256");
const otherKeys = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(keys.publicKey)), kid: "k1", alg: "RS256", use: "sig" };

const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));

interface Token {
  iss?: string;
  aud?: string;
  nonce?: string;
  expires?: number;
  key?: typeof keys.privateKey;
}

/** Google simulado: guarda lo que recibe y emite el ID token que se le pida. */
function setup(token: Token = {}, tokenError?: { status: number; error: string }, down?: "discovery" | "token" | "certs" | "timeout") {
  let nonce = "";
  const received: URLSearchParams[] = [];
  const open = vi.fn<Sessions["open"]>(() => Promise.resolve("t".repeat(43)));
  const { app, logs } = testApp({
    sessions: { open, find: () => Promise.resolve(null), close: () => Promise.resolve(), deleteAccount: () => Promise.resolve() },
    google: {
      clientId: CLIENT_ID,
      clientSecret: "secreto-de-prueba",
      cookieKey: new Uint8Array(32).fill(7),
      fetch: async (url, init) => {
        if (url.endsWith("/.well-known/openid-configuration")) {
          if (down === "discovery") return new Response("caído", { status: 503 });
          return json({
            issuer: ISSUER,
            authorization_endpoint: `${ISSUER}/o/oauth2/v2/auth`,
            token_endpoint: "https://oauth2.googleapis.com/token",
            jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
            id_token_signing_alg_values_supported: ["RS256"],
          });
        }
        if (url.endsWith("/certs") && down === "certs") return new Response("caído", { status: 503 });
        if (url.endsWith("/certs")) return json({ keys: [jwk] });
        received.push(new URLSearchParams(init.body as URLSearchParams));
        if (down === "token") return new Response("caído", { status: 503 });
        if (down === "timeout") throw new DOMException("lento", "TimeoutError");
        if (tokenError) return json({ error: tokenError.error }, tokenError.status);
        const now = Math.floor(Date.now() / 1000);
        const idToken = await new SignJWT({ nonce: token.nonce ?? nonce })
          .setProtectedHeader({ alg: "RS256", kid: "k1" })
          .setIssuer(token.iss ?? ISSUER)
          .setAudience(token.aud ?? CLIENT_ID)
          .setSubject("sub-privado")
          .setIssuedAt(now)
          .setExpirationTime(now + (token.expires ?? 300))
          .sign(token.key ?? keys.privateKey);
        return json({ access_token: "acceso", token_type: "Bearer", id_token: idToken });
      },
    },
  });
  async function start() {
    const res = await request(app).get("/api/auth/google").set("Host", "malo.example").set("X-Forwarded-Host", "malo.example");
    const url = new URL(res.headers.location ?? "");
    nonce = url.searchParams.get("nonce") ?? "";
    const setCookie = String(res.headers["set-cookie"]?.[0]);
    return { res, url, setCookie, cookie: setCookie.split(";")[0] ?? "", state: url.searchParams.get("state") ?? "" };
  }
  const callback = (query: Record<string, string>, cookie: string) =>
    request(app).get("/api/auth/google/callback").query(query).set("Cookie", cookie);
  return { app, logs, start, callback, open, received };
}

const expectBack = (res: { status: number; headers: Record<string, string> }, reason: string) => {
  expect(res.status).toBe(302);
  expect(res.headers.location).toBe(`/acceso?error=${reason}`);
};

afterEach(() => {
  vi.useRealTimers();
});

describe("inicio del login", () => {
  it("manda a Google con lo mínimo y guarda el intento cifrado", async () => {
    const { res, url, setCookie, state } = await setup().start();
    expect(res.status).toBe(302);
    expect(url.origin + url.pathname).toBe(`${ISSUER}/o/oauth2/v2/auth`);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: CLIENT_ID,
      redirect_uri: `${ORIGIN}/api/auth/google/callback`,
      response_type: "code",
      scope: "openid",
      code_challenge_method: "S256",
    });
    expect(setCookie).toMatch(/^__Host-oauth=\S+; Max-Age=600; Path=\/; .*HttpOnly; Secure; SameSite=Lax$/);
    expect(setCookie).not.toContain(state);
  });
});

describe("vuelta de Google", () => {
  it("acepta un token válido, manda el verificador PKCE y borra la cookie", async () => {
    const { start, callback, open, received, logs } = setup();
    const { cookie, state } = await start();
    const res = await callback({ code: "codigo", state }, `${cookie}; ${SESSION}`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/");
    // Le pasa la sesión anterior para que la cierre.
    expect(open).toHaveBeenCalledWith("sub-privado", "a".repeat(43));
    expect(res.headers["set-cookie"]?.[1]).toMatch(
      /^__Host-session=t{43}; Max-Age=2592000; Path=\/; .*HttpOnly; Secure; SameSite=Lax$/,
    );
    expect(res.headers["set-cookie"]?.[0]).toMatch(/^__Host-oauth=; .*Expires=Thu, 01 Jan 1970/);
    expect(received[0]?.get("code_verifier")).toMatch(/^[\w-]{43,}$/);
    expect(received[0]?.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain('"event":"login"');
    expect(logs[0]).not.toMatch(/sub-privado|codigo|t{43}/);
  });

  it.each<[string, Token]>([
    ["firma de otra clave", { key: otherKeys.privateKey }],
    ["otro emisor", { iss: "https://malo.example" }],
    ["otra audiencia", { aud: "otra-app" }],
    ["nonce ajeno", { nonce: "otro" }],
    ["token vencido", { expires: -3600 }],
  ])("rechaza %s", async (_name, token) => {
    const { start, callback, open, logs } = setup(token);
    const { cookie, state } = await start();
    const res = await callback({ code: "codigo", state }, cookie);
    expectBack(res, "fallo");
    expect(res.headers["set-cookie"]?.[0]).toMatch(/^__Host-oauth=; /);
    expect(open).not.toHaveBeenCalled();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("login_rejected");
    expect(logs[0]).not.toMatch(/sub-privado|codigo|secreto/);
  });

  it("rechaza sin llamar a Google un state ajeno, una cookie ausente, alterada o vencida", async () => {
    const { start, callback, received } = setup();
    const { cookie, state } = await start();
    const query = { code: "codigo", state };
    expectBack(await callback({ ...query, state: "otro" }, cookie), "fallo");
    expectBack(await callback(query, "otra=1"), "fallo");
    expectBack(await callback(query, `${cookie.slice(0, -4)}AAAA`), "fallo");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 11 * 60_000 });
    expectBack(await callback(query, cookie), "fallo");
    expect(received).toHaveLength(0);
  });

  it("vuelve a Acceso si el usuario cancela o el código ya se usó, sin repetir nada de la URL", async () => {
    const cancelled = setup();
    const a = await cancelled.start();
    expectBack(await cancelled.callback({ error: "access_denied", state: a.state }, a.cookie), "cancelado");
    const other = await cancelled.start();
    expectBack(await cancelled.callback({ error: "https://malo.example", state: other.state }, other.cookie), "fallo");
    const reused = setup({}, { status: 400, error: "invalid_grant" });
    const b = await reused.start();
    expectBack(await reused.callback({ code: "codigo", state: b.state }, b.cookie), "fallo");
  });

  it("trata una credencial mal cargada como falla propia y la registra", async () => {
    const { start, callback, logs } = setup({}, { status: 401, error: "invalid_client" });
    const { cookie, state } = await start();
    expectBack(await callback({ code: "codigo", state }, cookie), "fallo");
    expect(logs[0]).toContain("invalid_client");
    expect(logs[0]).toContain("requestId");
  });

  it.each(["token", "certs", "timeout"] as const)("no culpa al usuario si Google falla: %s", async (down) => {
    const { start, callback, open, logs } = setup({}, undefined, down);
    const { cookie, state } = await start();
    expectBack(await callback({ code: "codigo", state }, cookie), "fallo");
    expect(open).not.toHaveBeenCalled();
    expect(logs.join()).toContain("login_failed");
    expect(logs.join()).not.toMatch(/login_rejected|sub-privado|codigo/);
  });

  it("vuelve a Acceso si la base falla al abrir la sesión, sin dejar cookie", async () => {
    const { start, callback, open } = setup();
    open.mockRejectedValue(new Error("base caída"));
    const { cookie, state } = await start();
    const res = await callback({ code: "codigo", state }, cookie);
    expectBack(res, "fallo");
    expect(String(res.headers["set-cookie"])).not.toContain("__Host-session");
  });

  it("vuelve a Acceso y lo registra si Google no contesta al iniciar", async () => {
    const { app, logs } = setup({}, undefined, "discovery");
    expectBack(await request(app).get("/api/auth/google"), "fallo");
    expect(logs.join()).toContain("unexpected_error");
  });
});
