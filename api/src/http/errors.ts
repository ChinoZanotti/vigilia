import type { ApiError, ErrorCode, LoginError } from "@vigilia/shared/api";
import type { ErrorRequestHandler, Request, Response } from "express";
import type { Logger } from "pino";

export const requestId = (res: Response) => res.locals.requestId as string;

export function sendError(
  res: Response,
  status: number,
  code: ErrorCode,
  message: string,
  extra?: Omit<ApiError, "error">,
): void {
  res.status(status).json({ error: { code, message, requestId: requestId(res) }, ...extra } satisfies ApiError);
}

/** Al login se llega navegando: un error en JSON quedaría a la vista. Se vuelve a Acceso con un motivo de lista fija. */
export const isLogin = (req: Request) => /^\/api\/auth\/google(?:\/callback)?\/?(?:\?|$)/i.test(req.originalUrl);
export function backToLogin(res: Response, reason: LoginError): void {
  res.redirect(302, `/acceso?error=${reason}`);
}

/** Error previsto, con un mensaje que puede ver el usuario. */
export class AppError extends Error {
  readonly status: number;
  readonly publicCode: ErrorCode;
  readonly extra: Omit<ApiError, "error"> | undefined;

  constructor(status: number, publicCode: ErrorCode, message: string, extra?: Omit<ApiError, "error">) {
    super(message);
    this.status = status;
    this.publicCode = publicCode;
    this.extra = extra;
  }
}

export const notFound = () => new AppError(404, "not_found", "No encontramos lo que buscás.");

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
  (error: unknown, req, res, _next) => {
    if (error instanceof AppError && !res.headersSent) {
      // Sin el detalle: en un conflicto lleva la nota.
      logger.info({ event: "request_rejected", requestId: requestId(res), code: error.publicCode });
      sendError(res, error.status, error.publicCode, error.message, error.extra);
      return;
    }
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
    if (isLogin(req)) {
      backToLogin(res, "fallo");
      return;
    }
    sendError(res, 500, "internal", "Algo salió mal. Probá de nuevo.");
  };
