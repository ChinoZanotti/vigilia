import { campaignInput, notesInput, visitedInput } from "@vigilia/shared/api";
import { Router, type Request } from "express";
import { body, user, uuidParam } from "../http/input.ts";
import type { Campaigns } from "./service.ts";

const campaignId = (req: Request<{ id: string }>) => uuidParam(req.params.id);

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
    const input = body(visitedInput, req);
    res.json(await campaigns.setVisited(user(res), campaignId(req), req.params.placeId, input));
  });
  router.put("/:id/places/:placeId/notes", async (req, res) => {
    const input = body(notesInput, req);
    res.json(await campaigns.setNotes(user(res), campaignId(req), req.params.placeId, input));
  });
  return router;
}
