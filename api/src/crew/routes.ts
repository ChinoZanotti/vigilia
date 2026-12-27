import { crewChange, crewInput, priorityInput } from "@vigilia/shared/api";
import { Router } from "express";
import { body, user, uuidParam } from "../http/input.ts";
import type { Crew } from "./service.ts";

export function crewRoutes(crew: Crew): Router {
  const router = Router();

  router.get("/campaigns/:id/crew", async (req, res) => {
    res.json({ crew: await crew.list(user(res), uuidParam(req.params.id)) });
  });
  router.post("/campaigns/:id/crew", async (req, res) => {
    const { member, created } = await crew.add(user(res), uuidParam(req.params.id), body(crewInput, req));
    res.status(created ? 201 : 200).json(member);
  });
  router.patch("/campaigns/:id/crew/:memberId", async (req, res) => {
    const input = body(crewChange, req);
    res.json(await crew.change(user(res), uuidParam(req.params.id), uuidParam(req.params.memberId), input));
  });
  router.delete("/campaigns/:id/crew/:memberId", async (req, res) => {
    await crew.remove(user(res), uuidParam(req.params.id), uuidParam(req.params.memberId));
    res.status(204).end();
  });

  // Son de la cuenta, pero cuelgan de una campaña: si en otra pestaña entró otra persona, da 404 y no pisa las suyas.
  router.get("/campaigns/:id/priorities", async (req, res) => {
    res.json({ priorities: await crew.priorities(user(res), uuidParam(req.params.id)) });
  });
  router.put("/campaigns/:id/priorities/:abilityId", async (req, res) => {
    await crew.setPriority(user(res), uuidParam(req.params.id), req.params.abilityId, body(priorityInput, req).priority);
    res.status(204).end();
  });
  return router;
}
