import type { FastifyInstance } from "fastify";
import { buildReport } from "@fieldtrip/application";
import { ErrorCode } from "@fieldtrip/protocol";
import type { AppDeps } from "../app.js";

export function reportRoutes(app: FastifyInstance, deps: AppDeps): void {
  // GET /v1/sessions/:id/report
  app.get("/v1/sessions/:id/report", async (request, reply) => {
    const { id } = request.params as { id: string };
    const report = buildReport(deps.sessionRepo, id);
    reply.send(report);
  });
}
