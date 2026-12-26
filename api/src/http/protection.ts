import { isIP } from "node:net";
import type { Request, RequestHandler, Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import { requestId, sendError } from "./errors.ts";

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

/** Límite por minuto, en memoria: alcanza mientras haya una sola instancia. */
export function limit(name: string, perMinute: number, logger: Logger, key?: (req: Request, res: Response) => string) {
  return rateLimit({
    windowMs: 60_000,
    limit: perMinute,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    ...(key && { keyGenerator: key }),
    handler: (_req, res) => {
      logger.warn({ event: "rate_limited", limit: name, requestId: requestId(res) });
      sendError(res, 429, "rate_limited", "Hiciste muchos pedidos seguidos. Esperá un minuto y probá de nuevo.");
    },
  });
}
