import type { Express } from "express";

const COOKIE = "__Host-probe";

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
    res.cookie(COOKIE, "1", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600_000 });
    res.redirect(302, "/?probe=ok");
  });
  app.get("/api/probe/ip", (req, res) => {
    const chain = (req.get("x-forwarded-for") ?? "").split(",").map((ip) => ip.trim()).filter(Boolean);
    // El elemento N es la IP que daría Express con "trust proxy" = N.
    res.json({ hops: [req.socket.remoteAddress ?? null, ...chain.reverse()] });
  });
}
