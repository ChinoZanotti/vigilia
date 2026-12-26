import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler, type Express, type Response } from "express";
import helmet from "helmet";

export function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message, requestId: res.locals.requestId as string } });
}

// Un status 4xx solo es del cliente si el error está marcado como público (http-errors).
// Los de otros servicios, como Google, también traen status y son fallas nuestras.
function clientStatus(error: unknown): number | null {
  if (error instanceof URIError) return 400;
  if (typeof error !== "object" || error === null) return null;
  if (!("expose" in error) || error.expose !== true || !("status" in error)) return null;
  const { status } = error;
  return typeof status === "number" && status >= 400 && status < 500 ? status : null;
}

/** Solo códigos con forma de constante: el mensaje y la causa pueden traer datos sensibles. */
export function errorCode(error: unknown): string | undefined {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  return typeof code === "string" && /^[A-Z_]+$/.test(code) ? code : undefined;
}

const onError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = clientStatus(error);
  if (status !== null) {
    sendError(res, status, "bad_request", "La petición no es válida.");
    return;
  }
  console.error(
    JSON.stringify({
      level: "error",
      requestId: res.locals.requestId as string,
      error: error instanceof Error ? error.name : "unknown",
      code: errorCode(error),
    }),
  );
  sendError(res, 500, "internal", "Algo salió mal. Probá de nuevo.");
};

export function createApp(register?: (app: Express) => void): Express {
  const app = express();
  app.use(helmet());
  app.use((_req, res, next) => {
    res.locals.requestId = randomUUID();
    // Las respuestas pasan por el CDN del front: ninguna se puede guardar.
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "32kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  register?.(app);

  app.use((_req, res) => {
    sendError(res, 404, "not_found", "No encontramos lo que buscás.");
  });
  app.use(onError);
  return app;
}
