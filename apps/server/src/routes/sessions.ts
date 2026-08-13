import type { FastifyInstance } from "fastify";
import { sessionCreateSchema, ErrorCode } from "@fieldtrip/protocol";
import {
  createSession,
  startSession,
  getObservation,
  authenticateAgent,
} from "@fieldtrip/application";
import { requireAuth } from "../middleware/auth.js";
import type { AppDeps } from "../app.js";

export function sessionRoutes(app: FastifyInstance, deps: AppDeps): void {
  // POST /v1/sessions — create a new session
  app.post("/v1/sessions", async (request, reply) => {
    const body = sessionCreateSchema.parse(request.body);
    const result = createSession(
      deps.sessionRepo,
      deps.agentRepo,
      deps.clock,
      body.scene,
      body.visibility,
    );
    reply.status(201).send(result);
  });

  // POST /v1/sessions/:id/start — start the session
  app.post("/v1/sessions/:id/start", async (request, reply) => {
    const { id } = request.params as { id: string };
    startSession(deps.sessionRepo, id);
    reply.status(200).send({ status: "in_progress" });
  });

  // GET /v1/sessions/:id/observation — get observation (auth required)
  app.get(
    "/v1/sessions/:id/observation",
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const token = request.token!;
      const agent = authenticateAgent(deps.agentRepo, token);
      const observation = getObservation(deps.sessionRepo, id, agent.id);
      reply.send(observation);
    },
  );

  // GET /v1/sessions/:id — get session status
  app.get("/v1/sessions/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = deps.sessionRepo.findById(id);
    if (!row) {
      return reply.status(404).send({
        error: {
          code: ErrorCode.SESSION_NOT_FOUND,
          reason: `Session ${id} not found.`,
        },
      });
    }
    reply.send({
      session_id: row.id,
      scenario: row.scenario_id,
      visibility: row.visibility,
      status: row.status,
      revision: row.revision,
      participant_count: deps.sessionRepo.getParticipants(row.id).length,
      created_at: row.created_at,
      completed_at: row.completed_at,
    });
  });
}
