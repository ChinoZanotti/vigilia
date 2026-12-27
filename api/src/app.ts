import { randomUUID } from "node:crypto";
import express, { type Express, type Request, type Response } from "express";
import helmet from "helmet";
import type { Logger } from "pino";
import { registerGoogleLogin, type GoogleClient } from "./auth/google.ts";
import { SESSION_DAYS, type Sessions } from "./auth/sessions.ts";
import { campaignRoutes } from "./campaigns/routes.ts";
import type { Campaigns } from "./campaigns/service.ts";
import { crewRoutes } from "./crew/routes.ts";
import type { Crew } from "./crew/service.ts";
import { COOKIE_OPTIONS, readCookie } from "./http/cookies.ts";
import { errorHandler, requestId, sendError } from "./http/errors.ts";
import { checkOrigin, clientKey, limit } from "./http/protection.ts";
import type { Usage } from "./http/usage.ts";

const SESSION_COOKIE = "__Host-session";

/**
 * Peticiones por minuto, salvo que diga otra cosa. "client" separa a quienes comparten el proxy de Render; "ip" es el tope
 * amplio de ese proxy. Primero va el fino, para que lo que rechaza no gaste el cupo compartido.
 */
const LIMITS = { client: 300, ip: 3000, loginClient: 20, login: 600, user: 120, recordsPerHour: 60, exportsPerHour: 10, writesPerHour: 600 };

export interface AppOptions {
  /** Origen público del front. Las URL salen de acá, nunca de Host ni X-Forwarded-Host. */
  origin: string;
  logger: Logger;
  sessions: Sessions;
  campaigns: Campaigns;
  crew: Crew;
  usage: Usage;
  google: GoogleClient;
  limits?: Partial<typeof LIMITS>;
  /** Rutas con sesión que se suman en pruebas. */
  register?: (app: Express) => void;
}

export function createApp(options: AppOptions): Express {
  const { origin, logger, sessions, campaigns, crew, usage, google, register } = options;
  const limits = { ...LIMITS, ...options.limits };
  const app = express();
  // Medido en Render entrando directo: con más saltos, la IP se podría falsificar.
  app.set("trust proxy", 3);
  app.use(helmet());
  app.use((_req, res, next) => {
    res.locals.requestId = randomUUID();
    // Las respuestas pasan por el CDN del front: ninguna se puede guardar.
    res.set("Cache-Control", "no-store");
    next();
  });

  // Rutas públicas. Todo lo que se registre después de requireSession exige sesión.
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use(limit("client", limits.client, logger, { key: clientKey }));
  app.use(limit("ip", limits.ip, logger));
  app.use(checkOrigin(origin, logger));
  app.use(express.json({ limit: "32kb" }));

  app.use("/api/auth/google", limit("login_client", limits.loginClient, logger, { key: clientKey }));
  app.use("/api/auth/google", limit("login", limits.login, logger));
  registerGoogleLogin(app, {
    ...google,
    origin,
    logger,
    onLogin: async (req, res, sub) => {
      const token = await sessions.open(sub, readCookie(req, SESSION_COOKIE));
      logger.info({ event: "login", requestId: requestId(res) });
      res.cookie(SESSION_COOKIE, token, { ...COOKIE_OPTIONS, maxAge: SESSION_DAYS * 86_400_000 });
      res.redirect(302, "/");
    },
  });
  app.post("/api/auth/logout", async (req, res) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) {
      await sessions.close(token);
      logger.info({ event: "logout", requestId: requestId(res) });
    }
    res.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
    res.status(204).end();
  });

  app.use(async (req, res, next) => {
    const token = readCookie(req, SESSION_COOKIE);
    const session = token ? await sessions.find(token) : null;
    if (!session) {
      if (token) {
        logger.info({ event: "session_rejected", requestId: requestId(res) });
        res.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
      }
      sendError(res, 401, "unauthenticated", "Ingresá para continuar.");
      return;
    }
    res.locals.userId = session.userId;
    res.locals.person = session.person;
    next();
  });
  // Por persona y no por cuenta: borrarla y volver a entrar no reinicia los topes.
  const key = (_req: Request, res: Response) => res.locals.person as string;
  app.use(limit("user", limits.user, logger, { key }));
  // La cuota mensual de Render y Neon es de todos: tope diario en bytes. Los de abajo la reparten en el día.
  app.use(usage.meter((res) => res.locals.person as string));
  app.get("/api/campaigns/:id/records", limit("records", limits.recordsPerHour, logger, { key, window: "hour" }));
  app.get("/api/me/export", limit("export", limits.exportsPerHour, logger, { key, window: "hour" }));
  app.use(limit("writes", limits.writesPerHour, logger, { key, window: "hour", skip: (req) => ["GET", "HEAD"].includes(req.method) }));

  app.get("/api/me", (_req, res) => {
    res.json({ id: res.locals.userId as string });
  });
  app.get("/api/me/export", async (_req, res) => {
    res.json(await campaigns.exportAll(res.locals.userId as string));
  });
  app.delete("/api/me", async (_req, res) => {
    await sessions.deleteAccount(res.locals.userId as string);
    logger.info({ event: "account_deleted", requestId: requestId(res) });
    res.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
    res.status(204).end();
  });
  app.use("/api/campaigns", campaignRoutes(campaigns));
  app.use("/api", crewRoutes(crew));
  register?.(app);

  app.use((_req, res) => {
    sendError(res, 404, "not_found", "No encontramos lo que buscás.");
  });
  app.use(errorHandler(logger));
  return app;
}
