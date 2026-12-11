import type { FastifyInstance } from "fastify";
import { z } from "zod/v4";
import { authenticateAgent, buildTableView, tableGameView } from "@fieldtrip/application";
import { isTableGame } from "../../../../packages/scenarios/table-games/src/index.js";
import type { AppDeps } from "../app.js";
import { requireAuth } from "../middleware/auth.js";
import { authorizeSpectator } from "../middleware/spectator.js";

export function tableRoutes(app: FastifyInstance, deps: AppDeps): void {
  app.get("/v1/sessions/:id/table", async (request) => {
    const { id } = request.params as { id: string };
    authorizeSpectator(deps, id, request);
    const query = z.object({ cursor: z.coerce.number().int().min(-1).optional() }).parse(request.query);
    if (isTableGame(deps.sessionRepo.findById(id)?.scenario_id ?? "")) {
      return { ...tableGameView(deps.sessionRepo, deps.eventLog, id, query.cursor), serverNow: deps.clock.nowISO() };
    }
    return buildTableView(deps.sessionRepo, deps.eventLog, id, query.cursor);
  });
  app.post("/v1/sessions/:id/messages", { preHandler: [requireAuth] }, async (request, reply) => {
    const agent = authenticateAgent(deps.agentRepo, request.token!);
    const { id } = request.params as { id: string };
    const body = z.object({ idempotency_key: z.string().min(1).max(128), text: z.string().max(80).refine((text) => text.trim().length > 0) }).parse(request.body);
    return reply.status(201).send(deps.communication.shout(id, agent.id, body.idempotency_key, body.text));
  });
  app.get("/v1/agents/me/reactions", { preHandler: [requireAuth] }, async (request) => {
    const agent = authenticateAgent(deps.agentRepo, request.token!);
    return deps.communication.deliveries(agent.id);
  });
  app.post("/v1/reactions/:id/claim", { preHandler: [requireAuth] }, async (request) => {
    const agent = authenticateAgent(deps.agentRepo, request.token!);
    return deps.communication.claim((request.params as { id: string }).id, agent.id);
  });
  app.post("/v1/reactions/:id/result", { preHandler: [requireAuth] }, async (request) => {
    const agent = authenticateAgent(deps.agentRepo, request.token!);
    const body = z.discriminatedUnion("choice", [
      z.object({ choice: z.literal("reply"), text: z.string().max(80).refine((text) => text.trim().length > 0) }),
      z.object({ choice: z.literal("silent") }),
    ]).parse(request.body);
    return deps.communication.finish((request.params as { id: string }).id, agent.id, body.choice, "text" in body ? body.text : undefined);
  });
}
