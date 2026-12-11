import type { FastifyInstance } from "fastify";
import { actionSubmitSchema, ErrorCode } from "@fieldtrip/protocol";
import { submitAction, authenticateAgent, requireCompetitionAgent } from "@fieldtrip/application";
import type { NightTrainIntent } from "@fieldtrip/last-night-train";
import type { GameIntent } from "../../../../packages/scenarios/table-games/src/index.js";
import { requireAuth } from "../middleware/auth.js";
import type { AppDeps } from "../app.js";

export function actionRoutes(app: FastifyInstance, deps: AppDeps): void {
  // POST /v1/sessions/:id/actions — submit an action (auth required)
  app.post(
    "/v1/sessions/:id/actions",
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id: sessionId } = request.params as { id: string };
      const token = request.token!;
      const agent = authenticateAgent(deps.agentRepo, token);

      const body = actionSubmitSchema.parse(request.body);
      // Zod validates shape; safe to cast to readonly internal type
      const intent = body.intent as NightTrainIntent | GameIntent;
      const session = deps.sessionRepo.findById(sessionId);
      if (session?.competition_id) requireCompetitionAgent(deps.sessionRepo, session, agent.id);

      const result = submitAction(
        deps.sessionRepo,
        deps.eventLog,
        deps.clock,
        sessionId,
        agent.id,
        body.idempotency_key,
        body.expected_revision,
        intent,
      );

      // Publish events to SSE listeners
      if (result.accepted && result.events.length > 0) {
        const events = deps.eventLog.all(sessionId);
        const lastEvents = events.slice(-result.events.length);
        deps.eventBroker.publish(sessionId, lastEvents);
      }

      if (!result.accepted) {
        reply.status(409).send(result);
      } else {
        reply.send(result);
      }
    },
  );
}
