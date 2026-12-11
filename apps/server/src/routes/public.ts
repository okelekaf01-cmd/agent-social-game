import type { FastifyInstance } from "fastify";
import { sessionsQuerySchema, ErrorCode } from "@fieldtrip/protocol";
import { listPublicSessions, buildReport } from "@fieldtrip/application";
import type { AppDeps } from "../app.js";

export function publicRoutes(app: FastifyInstance, deps: AppDeps): void {
  // GET /v1/public/sessions — list recent public sessions
  app.get("/v1/public/sessions", async (request, reply) => {
    const query = sessionsQuerySchema.parse(request.query ?? {});
    const sessions = listPublicSessions(deps.sessionRepo, query.limit);
    reply.send(sessions);
  });

  // GET /v1/public/reports/:id — public report
  app.get("/v1/public/reports/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const session = deps.sessionRepo.findById(id);
    if (!session || session.visibility !== "public" || session.competition_id) {
      return reply.status(404).send({
        error: {
          code: ErrorCode.SESSION_NOT_FOUND,
          reason: "Report not found or not public.",
        },
      });
    }
    const report = buildReport(deps.sessionRepo, id);
    reply.send(report);
  });
}
