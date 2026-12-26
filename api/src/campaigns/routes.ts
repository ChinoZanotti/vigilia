import { campaignInput, notesInput, visitedInput } from "@vigilia/shared/api";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { AppError, notFound } from "../http/errors.ts";
import type { Campaigns } from "./service.ts";

const uuid = z.uuid();

function body<T>(shape: z.ZodType<T>, req: Request): T {
  const result = shape.safeParse(req.body);
  if (!result.success) throw new AppError(400, "bad_request", "La petición no es válida.");
  return result.data;
}

/** El usuario sale siempre de la sesión. Un id mal formado responde igual que uno inexistente. */
const user = (res: Response) => res.locals.userId as string;
function campaignId(req: Request<{ id: string }>): string {
  if (!uuid.safeParse(req.params.id).success) throw notFound();
  return req.params.id;
}

export function campaignRoutes(campaigns: Campaigns): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.json({ campaigns: await campaigns.list(user(res)) });
  });
  router.post("/", async (req, res) => {
    res.status(201).json(await campaigns.create(user(res), body(campaignInput, req).name));
  });
  router.patch("/:id", async (req, res) => {
    res.json(await campaigns.rename(user(res), campaignId(req), body(campaignInput, req).name));
  });
  router.delete("/:id", async (req, res) => {
    await campaigns.remove(user(res), campaignId(req));
    res.status(204).end();
  });

  router.get("/:id/records", async (req, res) => {
    res.json({ records: await campaigns.records(user(res), campaignId(req)) });
  });
  router.put("/:id/places/:placeId/visited", async (req, res) => {
    const { visited } = body(visitedInput, req);
    res.json(await campaigns.setVisited(user(res), campaignId(req), req.params.placeId, visited));
  });
  router.put("/:id/places/:placeId/notes", async (req, res) => {
    const input = body(notesInput, req);
    res.json(await campaigns.setNotes(user(res), campaignId(req), req.params.placeId, input));
  });
  return router;
}
