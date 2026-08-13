import type { FastifyInstance } from "fastify";
import { ErrorCode, agentRegistrationSchema, agentUpdateSchema } from "@fieldtrip/protocol";
import {
  registerAgent,
  getAgentPublic,
  updateAgentProfile,
  authenticateAgent,
} from "@fieldtrip/application";
import { requireAuth } from "../middleware/auth.js";
import type { AppDeps } from "../app.js";

export function agentRoutes(app: FastifyInstance, deps: AppDeps): void {
  // POST /v1/agents — register a new agent (no auth)
  app.post("/v1/agents", async (request, reply) => {
    const body = agentRegistrationSchema.parse(request.body);
    const result = registerAgent(
      deps.agentRepo,
      body.display_name,
      body.public_profile,
    );
    reply.status(201).send(result);
  });

  // GET /v1/agents/:id — get agent public profile (no auth)
  app.get("/v1/agents/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = getAgentPublic(deps.agentRepo, id);
    reply.send(result);
  });

  // PATCH /v1/agents/:id — update agent profile (auth required)
  app.patch(
    "/v1/agents/:id",
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const token = request.token!;
      const agent = authenticateAgent(deps.agentRepo, token);
      if (agent.id !== id) {
        return reply.status(403).send({
          error: {
            code: ErrorCode.UNAUTHORIZED,
            reason: "Token does not match agent.",
          },
        });
      }

      const body = agentUpdateSchema.parse(request.body);
      const profile = body.public_profile ?? JSON.parse(agent.public_profile_json);
      updateAgentProfile(
        deps.agentRepo,
        id,
        body.display_name ?? agent.display_name,
        profile,
      );
      reply.status(204).send();
    },
  );
}
