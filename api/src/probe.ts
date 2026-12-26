import type { Express, Response } from "express";

const COOKIE = "__Host-probe";
const LOGIN_COOKIE = "__Host-probe-login";
const OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600_000 } as const;

/** Imita el final del login real: deja una cookie y vuelve al sitio. No guarda ni muestra quién entró. */
export function onProbeLogin(res: Response): void {
  res.cookie(LOGIN_COOKIE, "1", OPTIONS);
  res.redirect(302, "/api/probe/login");
}

/**
 * Rutas temporales de la fase 3: muestran qué llega a la API a través de Render.
 * Solo se activan con PROBE=true y se borran al cerrar la fase.
 */
export function registerProbe(app: Express): void {
  app.all("/api/probe/echo", (req, res) => {
    res.json({
      method: req.method,
      body: (req.body as unknown) ?? null,
      origin: req.get("origin") ?? null,
      contentType: req.get("content-type") ?? null,
      cookie: (req.get("cookie") ?? "").split("; ").includes(`${COOKIE}=1`),
    });
  });
  app.get("/api/probe/redirect", (_req, res) => {
    res.cookie(COOKIE, "1", OPTIONS);
    res.redirect(302, "/?probe=ok");
  });
  app.get("/api/probe/login", (req, res) => {
    const ok = (req.get("cookie") ?? "").split("; ").includes(`${LOGIN_COOKIE}=1`);
    res.type("text").send(ok ? "Login correcto: la cookie volvió." : "Sin login: la cookie no llegó.");
  });
  app.get("/api/probe/ip", (req, res) => {
    const chain = (req.get("x-forwarded-for") ?? "").split(",").map((ip) => ip.trim()).filter(Boolean);
    // El elemento N es la IP que daría Express con "trust proxy" = N.
    res.json({ hops: [req.socket.remoteAddress ?? null, ...chain.reverse()] });
  });
}
