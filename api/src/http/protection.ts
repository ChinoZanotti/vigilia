import { isIP } from "node:net";
import type { Request, RequestHandler, Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import { backToLogin, isLogin, requestId, sendError } from "./errors.ts";

/** Contra CSRF: lo que modifica datos tiene que venir de nuestro propio front y en JSON. */
export const checkOrigin =
  (origin: string, logger: Logger): RequestHandler =>
  (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      next();
      return;
    }
    if (req.get("origin") !== origin) {
      logger.warn({ event: "origin_rejected", requestId: requestId(res) });
      sendError(res, 403, "forbidden", "La petición no es válida.");
      return;
    }
    // Los navegadores mandan Content-Length: 0 cuando no hay cuerpo.
    const empty = req.get("content-length") === "0" || req.is("application/json") === null;
    if (!empty && !req.is("application/json")) {
      sendError(res, 415, "unsupported_media_type", "La petición no es válida.");
      return;
    }
    next();
  };

/**
 * Por el front, req.ip es un proxy de Render compartido y el cliente está a 6 saltos (medido).
 * Quien entra directo puede inventar ese salto, pero no su req.ip: solo gasta su propio cupo.
 */
export function clientKey(req: Request): string {
  const hop = req.get("x-forwarded-for")?.split(",").at(-6)?.trim() ?? "";
  return `${ipKeyGenerator(req.ip ?? "")}|${isIP(hop) ? ipKeyGenerator(hop) : ""}`;
}

interface LimitOptions {
  key?: (req: Request, res: Response) => string;
  /** Por defecto, un minuto. */
  window?: "minute" | "hour";
  /** Pedidos que no cuentan. */
  skip?: (req: Request) => boolean;
}

/** En memoria: alcanza mientras haya una sola instancia. */
export function limit(name: string, max: number, logger: Logger, { key, window = "minute", skip }: LimitOptions = {}) {
  const wait = window === "hour" ? "Probá de nuevo más tarde." : "Esperá un minuto y probá de nuevo.";
  return rateLimit({
    windowMs: window === "hour" ? 3_600_000 : 60_000,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    ...(key && { keyGenerator: key }),
    ...(skip && { skip }),
    handler: (req, res) => {
      logger.warn({ event: "rate_limited", limit: name, requestId: requestId(res) });
      if (isLogin(req)) {
        backToLogin(res, "espera");
        return;
      }
      sendError(res, 429, "rate_limited", `Hiciste muchos pedidos seguidos. ${wait}`);
    },
  });
}
