import type { ErrorRequestHandler, Response } from "express";
import type { Logger } from "pino";

export const requestId = (res: Response) => res.locals.requestId as string;

export function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message, requestId: requestId(res) } });
}

/** Solo códigos con forma de constante: el mensaje y la causa pueden traer datos sensibles. */
export function errorCode(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  if ("code" in error && typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code)) return error.code;
  return errorCode(error.cause);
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

export const errorHandler =
  (logger: Logger): ErrorRequestHandler =>
  // Express reconoce los manejadores de error por sus cuatro parámetros.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  (error: unknown, _req, res, _next) => {
    const status = clientStatus(error);
    if (status !== null && !res.headersSent) {
      sendError(res, status, "bad_request", "La petición no es válida.");
      return;
    }
    logger.error({
      event: "unexpected_error",
      requestId: requestId(res),
      error: error instanceof Error ? error.name : "unknown",
      code: errorCode(error),
    });
    if (res.headersSent) {
      // Pasarlo a Express lo imprimiría completo, con los datos de la consulta.
      res.destroy();
      return;
    }
    sendError(res, 500, "internal", "Algo salió mal. Probá de nuevo.");
  };
