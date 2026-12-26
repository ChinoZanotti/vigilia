import type { Express, Response } from "express";
import { EncryptJWT, jwtDecrypt } from "jose";
import * as oidc from "openid-client";
import { errorCode, sendError } from "../app.ts";

const COOKIE = "__Host-oauth";
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;
const MINUTES = 10;

export interface GoogleLogin {
  /** Origen público del front. Las URL salen de acá, nunca de Host ni X-Forwarded-Host. */
  origin: string;
  clientId: string;
  clientSecret: string;
  /** 32 bytes para cifrar la cookie temporal. */
  cookieKey: Uint8Array;
  /** Recibe el identificador de Google ya verificado y responde. */
  onLogin: (res: Response, sub: string) => void | Promise<void>;
  /** Solo para pruebas: reemplaza la red. */
  fetch?: oidc.CustomFetch;
}

/** Google caído o con respuestas que no se entienden: no es un rechazo al usuario. */
const UPSTREAM = new Set([
  "OAUTH_TIMEOUT",
  "OAUTH_ABORT",
  "OAUTH_PARSE_ERROR",
  "OAUTH_RESPONSE_IS_NOT_CONFORM",
  "OAUTH_RESPONSE_IS_NOT_JSON",
]);

/** Motivo si el intento no es válido; null si la falla es nuestra o de Google. */
function rejection(error: unknown): string | null {
  if (error instanceof oidc.AuthorizationResponseError) return error.code;
  if (error instanceof oidc.ResponseBodyError) return error.error === "invalid_grant" ? error.error : null;
  if (error instanceof oidc.ClientError && error.code && !UPSTREAM.has(error.code)) return error.code;
  return null;
}

interface Attempt {
  state: string;
  nonce: string;
  verifier: string;
}

function readCookie(header: string | undefined): string | null {
  const prefix = `${COOKIE}=`;
  return header?.split("; ").find((c) => c.startsWith(prefix))?.slice(prefix.length) ?? null;
}

export function registerGoogleLogin(app: Express, options: GoogleLogin): void {
  const { origin, clientId, clientSecret, cookieKey, onLogin } = options;
  const redirectUri = `${origin}/api/auth/google/callback`;

  let pending: Promise<oidc.Configuration> | undefined;
  // Se consulta a Google una sola vez; si falla, el próximo intento vuelve a probar.
  const google = () =>
    (pending ??= oidc
      .discovery(new URL("https://accounts.google.com"), clientId, clientSecret, undefined, {
        timeout: 10,
        ...(options.fetch && { [oidc.customFetch]: options.fetch }),
      })
      .then((config) => {
        // Verifica también la firma del ID token, que la librería omite por defecto.
        oidc.enableNonRepudiationChecks(config);
        return config;
      })
      .catch((error: unknown) => {
        pending = undefined;
        throw error;
      }));

  const seal = (attempt: Attempt) =>
    new EncryptJWT({ ...attempt })
      .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
      .setExpirationTime(`${MINUTES}m`)
      .encrypt(cookieKey);

  async function unseal(value: string | null): Promise<Attempt | null> {
    if (!value) return null;
    try {
      const { payload } = await jwtDecrypt<Attempt>(value, cookieKey, {
        keyManagementAlgorithms: ["dir"],
        contentEncryptionAlgorithms: ["A256GCM"],
        requiredClaims: ["exp"],
      });
      return payload;
    } catch {
      return null;
    }
  }

  function reject(res: Response, reason: string): void {
    console.warn(
      JSON.stringify({ level: "warn", event: "login_rejected", requestId: res.locals.requestId as string, reason }),
    );
    sendError(res, 400, "login_failed", "No pudimos iniciar sesión. Probá de nuevo.");
  }

  app.get("/api/auth/google", async (_req, res) => {
    const config = await google();
    const attempt = { state: oidc.randomState(), nonce: oidc.randomNonce(), verifier: oidc.randomPKCECodeVerifier() };
    const url = oidc.buildAuthorizationUrl(config, {
      redirect_uri: redirectUri,
      scope: "openid",
      state: attempt.state,
      nonce: attempt.nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(attempt.verifier),
      code_challenge_method: "S256",
    });
    res.cookie(COOKIE, await seal(attempt), { ...COOKIE_OPTIONS, maxAge: MINUTES * 60_000 });
    res.redirect(302, url.href);
  });

  app.get("/api/auth/google/callback", async (req, res) => {
    // Un solo uso: se borra siempre, salga bien o mal.
    res.clearCookie(COOKIE, COOKIE_OPTIONS);
    const attempt = await unseal(readCookie(req.get("cookie")));
    if (!attempt) {
      reject(res, "missing_attempt");
      return;
    }
    const url = new URL(redirectUri);
    url.search = new URL(req.originalUrl, origin).search;
    const config = await google();
    let sub: string | undefined;
    try {
      const tokens = await oidc.authorizationCodeGrant(config, url, {
        expectedState: attempt.state,
        expectedNonce: attempt.nonce,
        pkceCodeVerifier: attempt.verifier,
        idTokenExpected: true,
      });
      sub = tokens.claims()?.sub;
    } catch (error) {
      const reason = rejection(error);
      if (reason === null) {
        const detail = error instanceof oidc.ResponseBodyError ? error.error : errorCode(error);
        console.error(
          JSON.stringify({ level: "error", event: "login_failed", requestId: res.locals.requestId as string, reason: detail }),
        );
        throw error;
      }
      reject(res, reason);
      return;
    }
    if (!sub) {
      reject(res, "missing_sub");
      return;
    }
    await onLogin(res, sub);
  });
}
