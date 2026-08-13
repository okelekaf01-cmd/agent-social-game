import { randomUUID } from "node:crypto";
import { ErrorCode } from "@fieldtrip/protocol";
import type { AgentRepo } from "@fieldtrip/infrastructure";
import { newAgentId } from "@fieldtrip/infrastructure";
import { AppError } from "./app-error.js";

export function registerAgent(
  repo: AgentRepo,
  displayName: string,
  publicProfile: unknown,
): { agentId: string; accessToken: string; expiresAt: string } {
  const agentId = newAgentId();
  const accessToken = `agt_${randomUUID()}`;
  // Token expires in 30 days
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  repo.insert(agentId, displayName, publicProfile, accessToken);

  return { agentId, accessToken, expiresAt };
}

export function getAgentPublic(
  repo: AgentRepo,
  agentId: string,
) {
  const agent = repo.findById(agentId);
  if (!agent) {
    throw new AppError(ErrorCode.AGENT_NOT_FOUND, `Agent ${agentId} not found.`, 404);
  }
  return {
    agent_id: agent.id,
    display_name: agent.display_name,
    public_profile: JSON.parse(agent.public_profile_json),
    status: agent.status,
    created_at: agent.created_at,
  };
}

export function updateAgentProfile(
  repo: AgentRepo,
  agentId: string,
  displayName: string,
  publicProfile: unknown,
) {
  const agent = repo.findById(agentId);
  if (!agent) {
    throw new AppError(ErrorCode.AGENT_NOT_FOUND, `Agent ${agentId} not found.`, 404);
  }
  repo.updateProfile(agentId, displayName, publicProfile);
}

export function authenticateAgent(
  repo: AgentRepo,
  token: string,
) {
  const agent = repo.findByToken(token);
  if (!agent) {
    throw new AppError(ErrorCode.UNAUTHORIZED, "Invalid or expired token.", 401);
  }
  return agent;
}
