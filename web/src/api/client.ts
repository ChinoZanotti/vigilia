import type { ApiError, ErrorCode, PlaceRecord } from "@vigilia/shared/api";

/** El plan gratuito tarda hasta un minuto en despertar la API: se espera un poco más. */
const TIMEOUT = 70_000;
const RETRIES_ASLEEP = 15;
const RETRIES_INTERNAL = 2;

/** Falla de un pedido. Sin `code`, no contestó la API: está dormida o no hay red. */
export class RequestFailure extends Error {
  readonly code: ErrorCode | null;
  readonly status: number;
  /** Solo en notes_conflict: lo que hay guardado. */
  readonly current: PlaceRecord | undefined;

  constructor(code: ErrorCode | null, status: number, message: string, current?: PlaceRecord) {
    super(message);
    this.name = "RequestFailure";
    this.code = code;
    this.status = status;
    this.current = current;
  }
}

const asleep = (status = 0) => new RequestFailure(null, status, "El servidor no responde.");

function isApiError(data: unknown): data is ApiError {
  return typeof data === "object" && data !== null && "error" in data && typeof data.error === "object" && data.error !== null && "code" in data.error;
}

interface RequestOptions {
  method?: "POST" | "PUT" | "PATCH" | "DELETE";
  body?: object;
  signal?: AbortSignal;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  // A mano y no con AbortSignal.any: falta en iPhone anteriores a iOS 17.4 y ahí no andaría ningún pedido.
  const controller = new AbortController();
  const cancel = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) cancel();
  options.signal?.addEventListener("abort", cancel);
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    return await send<T>(path, options, controller.signal);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}

async function send<T>(path: string, options: RequestOptions, signal: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      signal,
      ...(options.method && { method: options.method }),
      ...(options.body && { body: JSON.stringify(options.body), headers: { "Content-Type": "application/json" } }),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw asleep();
  }
  if (response.status === 204) return undefined as T;
  // Mientras la API despierta, Render contesta con una página suya o con 502 y 503.
  const isJson = response.headers.get("content-type")?.includes("application/json") ?? false;
  if (!isJson || [502, 503, 504].includes(response.status)) throw asleep(response.status);
  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    if (options.signal?.aborted) throw error;
    // La API contestó y el cuerpo se cortó: ya gastó cupo, así que se reintenta poco.
    throw new RequestFailure("internal", 500, "La respuesta llegó incompleta.");
  }
  if (response.ok) return data as T;
  if (!isApiError(data)) throw asleep(response.status);
  throw new RequestFailure(data.error.code, response.status, data.error.message, data.current);
}

/** Nunca se reintenta un 4xx: no se arregla solo y gasta el cupo de pedidos. */
export function shouldRetry(failures: number, error: Error): boolean {
  if (!(error instanceof RequestFailure)) return false;
  if (error.status >= 400 && error.status < 500) return false;
  if (error.code === null) return failures < RETRIES_ASLEEP;
  return error.status >= 500 && failures < RETRIES_INTERNAL;
}

export const retryDelay = (failures: number, error: Error) =>
  error instanceof RequestFailure && error.code === null ? 4_000 : 1_000 * 2 ** failures;
