import type { FastifyRequest } from "fastify";
import { AppError, requireCompetitionAgent, requireCompetitionRoom } from "@fieldtrip/application";
import { ErrorCode } from "@fieldtrip/protocol";
import type { AppDeps } from "../app.js";
import { extractToken } from "./auth.js";

export function authorizeSpectator(deps: AppDeps, sessionId: string, request: FastifyRequest): void {
  const session = deps.sessionRepo.findById(sessionId);
  if (!session) throw new AppError(ErrorCode.SESSION_NOT_FOUND, "Table not found.", 404);
  if (session.competition_id && session.visibility === "public" && session.status === "completed") {
    if (!deps.sessionRepo.competitions.readable(session.competition_id)) {
      throw new AppError(ErrorCode.SESSION_NOT_FOUND, "Table not found.", 404);
    }
    return;
  }
  requireCompetitionRoom(deps.sessionRepo, session);
  if (!session.competition_id && session.visibility !== "private") return;
  const token = extractToken(request);
  if (token && deps.sessionRepo.assertHostToken(sessionId, token)) return;
  const agent = token ? deps.agentRepo.findByToken(token) : undefined;
  if (agent && deps.sessionRepo.isParticipant(sessionId, agent.id)) {
    requireCompetitionAgent(deps.sessionRepo, session, agent.id);
    return;
  }
  throw new AppError(ErrorCode.UNAUTHORIZED, "Private table requires a host or seated Agent token.", 403);
}
