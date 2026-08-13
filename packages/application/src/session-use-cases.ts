import {
  createKernelState,
  type KernelState,
} from "@fieldtrip/game-kernel";
import {
  createNightTrainState,
  lastNightTrainScenario,
  type AgentRegistration,
  type NightTrainState,
} from "@fieldtrip/last-night-train";
import {
  computeDeadlineISO,
  newSessionId,
  type SessionRepo,
  type AgentRepo,
  type Clock,
} from "@fieldtrip/infrastructure";
import { ErrorCode } from "@fieldtrip/protocol";
import { AppError } from "./app-error.js";
import { DEFAULT_AGENTS } from "@fieldtrip/testkit";

export function createSession(
  repo: SessionRepo,
  agentRepo: AgentRepo,
  clock: Clock,
  scene: string,
  visibility: "private" | "link" | "public",
) {
  // For v0.1 we only support last-night-train, using 4 house agents
  if (scene !== "last-night-train") {
    throw new AppError(
      ErrorCode.INVALID_REQUEST,
      `Unknown scene: ${scene}. Only "last-night-train" is available.`,
    );
  }

  const sessionId = newSessionId();
  const seed = Math.floor(Math.random() * 2_147_483_647);
  const agents: AgentRegistration[] = DEFAULT_AGENTS.map((a) => ({
    id: a.id,
    name: a.name,
  }));

  // Ensure the house agents exist in the DB
  for (const agent of agents) {
    if (!agentRepo.findById(agent.id)) {
      agentRepo.insert(agent.id, agent.name, { traits: [] }, `house_${agent.id}`);
    }
  }

  const gameState = createNightTrainState(sessionId, agents, seed);
  const kernelState = createKernelState(gameState);
  const deadline = computeDeadlineISO(clock, 12); // 12 rounds * 60s

  repo.create(sessionId, scene, visibility, kernelState, deadline);

  // Add all house agents as participants
  agents.forEach((agent, index) => {
    repo.addParticipant(sessionId, agent.id, index);
  });

  return {
    session_id: sessionId,
    status: "waiting" as const,
    participant_count: agents.length,
  };
}

export function startSession(
  repo: SessionRepo,
  sessionId: string,
) {
  const row = repo.findById(sessionId);
  if (!row) {
    throw new AppError(ErrorCode.SESSION_NOT_FOUND, `Session ${sessionId} not found.`, 404);
  }
  if (row.status !== "waiting") {
    throw new AppError(
      ErrorCode.INVALID_REQUEST,
      `Session is ${row.status}, cannot start.`,
    );
  }
  repo.updateStatus(sessionId, "in_progress");
}

export function getSessionState(
  repo: SessionRepo,
  sessionId: string,
): KernelState<NightTrainState> {
  const row = repo.findById(sessionId);
  if (!row) {
    throw new AppError(ErrorCode.SESSION_NOT_FOUND, `Session ${sessionId} not found.`, 404);
  }
  return JSON.parse(row.state_json) as KernelState<NightTrainState>;
}

export function getObservation(
  repo: SessionRepo,
  sessionId: string,
  agentId: string,
) {
  const row = repo.findById(sessionId);
  if (!row) {
    throw new AppError(ErrorCode.SESSION_NOT_FOUND, `Session ${sessionId} not found.`, 404);
  }
  if (!repo.isParticipant(sessionId, agentId)) {
    throw new AppError(ErrorCode.UNAUTHORIZED, "Agent is not a participant.", 401);
  }

  const kernelState = JSON.parse(row.state_json) as KernelState<NightTrainState>;
  return lastNightTrainScenario.observe(kernelState.scenario, agentId);
}

export function listPublicSessions(
  repo: SessionRepo,
  limit: number,
) {
  const rows = repo.listPublic(limit);
  return rows.map((row) => ({
    session_id: row.id,
    scene: row.scenario_id,
    status: row.status,
    participant_count: repo.getParticipants(row.id).length,
    created_at: row.created_at,
    completed_at: row.completed_at,
  }));
}
