import type { Request, Response } from "express";
import { z } from "zod";
import { AppError, notFound } from "./errors.ts";

const uuid = z.uuid();

export function body<T>(shape: z.ZodType<T>, req: Pick<Request, "body">): T {
  const result = shape.safeParse(req.body);
  if (!result.success) throw new AppError(400, "bad_request", "La petición no es válida.");
  return result.data;
}

/** El usuario sale siempre de la sesión. */
export const user = (res: Response) => res.locals.userId as string;

/** Un id mal formado responde igual que uno inexistente. */
export function uuidParam(value: string): string {
  if (!uuid.safeParse(value).success) throw notFound();
  return value;
}
