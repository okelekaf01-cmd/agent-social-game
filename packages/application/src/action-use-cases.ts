import {
  executeCommand,
  type KernelState,
} from "@fieldtrip/game-kernel";
import {
  lastNightTrainScenario,
  type NightTrainEvent,
  type NightTrainIntent,
  type NightTrainState,
} from "@fieldtrip/last-night-train";
import {
  newTaskId,
  type SessionRepo,
  type EventLog,
  type Clock,
  computeDeadlineISO,
} from "@fieldtrip/infrastructure";
import { ErrorCode } from "@fieldtrip/protocol";
import type { ActionSubmitResponse } from "@fieldtrip/protocol";
import { AppError } from "./app-error.js";
import { isTableGame, type GameIntent } from "../../scenarios/table-games/src/index.js";
import { submitTableGameAction } from "./table-game-use-cases.js";

export function submitAction(
  sessionRepo: SessionRepo,
  eventLog: EventLog,
  clock: Clock,
  sessionId: string,
  agentId: string,
  idempotencyKey: string,
  expectedRevision: number,
  intent: NightTrainIntent | GameIntent,
): ActionSubmitResponse {
  if (isTableGame(sessionRepo.findById(sessionId)?.scenario_id ?? "")) return submitTableGameAction(sessionRepo, eventLog, clock, sessionId, agentId, idempotencyKey, expectedRevision, intent as GameIntent);
  return sessionRepo.transaction(() => submitActionInTransaction(
    sessionRepo, eventLog, clock, sessionId, agentId, idempotencyKey, expectedRevision, intent as NightTrainIntent,
  ));
}

function submitActionInTransaction(
  sessionRepo: SessionRepo, eventLog: EventLog, clock: Clock,
  sessionId: string, agentId: string, idempotencyKey: string,
  expectedRevision: number, intent: NightTrainIntent,
): ActionSubmitResponse {
  // 1. Load session
  const row = sessionRepo.findById(sessionId);
  if (!row) {
    throw new AppError(
      ErrorCode.SESSION_NOT_FOUND,
      `Session ${sessionId} not found.`,
      404,
    );
  }
  if (!sessionRepo.isParticipant(sessionId, agentId)) {
    throw new AppError(ErrorCode.UNAUTHORIZED, "Agent is not a participant in this session.", 403);
  }
  const previous = sessionRepo.findAcceptedRequest(sessionId, idempotencyKey);
  if (previous) {
    if (previous.agent_id !== agentId || previous.intent_json !== JSON.stringify(intent)) {
      throw new AppError(ErrorCode.DUPLICATE_IDEMPOTENCY_KEY, "Idempotency key was used for a different action.", 409);
    }
    return { accepted: true, revision: row.revision, events: [] };
  }
  if (row.status === "completed") {
    throw new AppError(
      ErrorCode.SESSION_COMPLETED,
      "The session has already completed.",
    );
  }
  if (row.status === "waiting") {
    throw new AppError(
      ErrorCode.SESSION_NOT_STARTED,
      "The session has not started yet.",
    );
  }

  // 2. Verify participant
  if (!sessionRepo.isParticipant(sessionId, agentId)) {
    throw new AppError(
      ErrorCode.UNAUTHORIZED,
      "Agent is not a participant in this session.",
      401,
    );
  }

  // 3. Parse state
  const kernelState = JSON.parse(row.state_json) as KernelState<NightTrainState>;

  // 4. Execute command
  const outcome = executeCommand(lastNightTrainScenario, kernelState, {
    actorId: agentId,
    expectedRevision,
    idempotencyKey,
    intent,
  });

  // 5. Record the action request
  const requestId = newTaskId();
  sessionRepo.recordActionRequest(
    requestId,
    sessionId,
    agentId,
    idempotencyKey,
    intent,
    outcome.accepted,
    outcome.accepted ? null : outcome.code,
  );

  // 6. Handle duplicate or rejected
  if (!outcome.accepted) {
    return {
      accepted: false,
      revision: kernelState.revision,
      error_code: outcome.code,
      error_reason: outcome.reason,
    };
  }

  if (outcome.duplicate) {
    return {
      accepted: true,
      revision: kernelState.revision,
      events: [],
    };
  }

  // 7. Persist state update with optimistic locking
  const isTerminal = lastNightTrainScenario.isTerminal(outcome.state.scenario);
  const newStatus = isTerminal ? "completed" : "in_progress";

  const updated = sessionRepo.updateState(
    sessionId,
    expectedRevision,
    outcome.state,
    newStatus,
  );

  if (!updated) {
    throw new AppError(
      ErrorCode.REVISION_CONFLICT,
      "Concurrent modification detected. Re-read the observation and try again.",
      409,
    );
  }

  // 8. Append events to event log
  for (const ev of outcome.events) {
    eventLog.append(sessionId, ev.type, ev);
  }

  // 9. Extend deadline for next round
  const remainingRounds = isTerminal ? 0 : estimateRemainingRounds(outcome.state);
  const newDeadline = computeDeadlineISO(clock, remainingRounds);
  sessionRepo.updateDeadline(sessionId, newDeadline);

  return {
    accepted: true,
    revision: outcome.state.revision,
    events: outcome.events.map((e) => ({
      type: e.type,
      ...(e as unknown as Record<string, unknown>),
    })),
  };
}

function estimateRemainingRounds(state: KernelState<NightTrainState>): number {
  // Each agent has 1 action per round, 3 stages, so ~12 total actions
  // remaining = 12 - current revision
  return Math.max(1, 12 - state.revision);
}
