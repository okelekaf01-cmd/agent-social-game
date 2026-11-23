import type { ActionSubmitResponse } from "@fieldtrip/protocol";
import type { NightTrainObservation } from "@fieldtrip/last-night-train";
import { submitAction } from "./action-use-cases.js";
import { getObservation } from "./session-use-cases.js";
import {
  HOUSE_RESIDENTS,
  chooseResidentIntent,
  isHouseResident,
} from "./resident-policy.js";
import type { Clock, EventLog, SessionRepo } from "@fieldtrip/infrastructure";

export interface ResidentTurnCandidate {
  readonly sessionId: string;
  readonly agentId: string;
  readonly expectedRevision: number;
}

export interface ResidentRunnerPorts {
  readonly listTurnCandidates: () => readonly ResidentTurnCandidate[];
  readonly getObservation: (
    sessionId: string,
    agentId: string,
  ) => NightTrainObservation;
  readonly submitAction: (
    sessionId: string,
    agentId: string,
    idempotencyKey: string,
    expectedRevision: number,
    intent: ReturnType<typeof chooseResidentIntent>,
  ) => ActionSubmitResponse;
  readonly nowEpochMs?: () => number;
}

export interface ResidentRunResult {
  readonly scanned: number;
  readonly attempted: number;
  readonly accepted: number;
  readonly skipped: number;
  readonly failed: number;
}

export function buildResidentRunnerPorts(
  sessionRepo: SessionRepo,
  eventLog: EventLog,
  clock: Clock,
): ResidentRunnerPorts {
  return {
    listTurnCandidates: () => [],
    getObservation: (sessionId, agentId) =>
      getObservation(sessionRepo, sessionId, agentId),
    submitAction: (sessionId, agentId, idempotencyKey, expectedRevision, intent) =>
      submitAction(
        sessionRepo,
        eventLog,
        clock,
        sessionId,
        agentId,
        idempotencyKey,
        expectedRevision,
        intent,
      ),
    nowEpochMs: () => clock.epochMs(),
  };
}

export function runResidentTurnCycle(
  ports: ResidentRunnerPorts,
): ResidentRunResult {
  const candidates = ports.listTurnCandidates();
  let attempted = 0;
  let accepted = 0;
  let skipped = 0;
  let failed = 0;
  const advancedSessions = new Set<string>();

  for (const candidate of candidates) {
    if (advancedSessions.has(candidate.sessionId)) {
      skipped += 1;
      continue;
    }
    if (!isHouseResident(candidate.agentId)) {
      skipped += 1;
      continue;
    }

    const persona =
      HOUSE_RESIDENTS.find((agent) => agent.id === candidate.agentId)?.persona;
    if (persona === undefined) {
      skipped += 1;
      continue;
    }

    try {
      const observation = ports.getObservation(
        candidate.sessionId,
        candidate.agentId,
      );
      if (!observation.isYourTurn) {
        skipped += 1;
        continue;
      }

      attempted += 1;
      const intent = chooseResidentIntent(observation, persona);
      const idempotencyKey = [
        "resident-runner",
        candidate.sessionId,
        String(candidate.expectedRevision),
        candidate.agentId,
      ].join(":");
      const outcome = ports.submitAction(
        candidate.sessionId,
        candidate.agentId,
        idempotencyKey,
        candidate.expectedRevision,
        intent,
      );

      if (outcome.accepted) {
        accepted += 1;
        advancedSessions.add(candidate.sessionId);
      } else {
        skipped += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return {
    scanned: candidates.length,
    attempted,
    accepted,
    skipped,
    failed,
  };
}
