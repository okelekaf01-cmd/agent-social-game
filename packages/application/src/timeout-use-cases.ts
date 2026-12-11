import {
  executeCommand,
  type KernelState,
} from "@fieldtrip/game-kernel";
import {
  lastNightTrainScenario,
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
import { isTableGame, observeGame } from "../../scenarios/table-games/src/index.js";
import { chooseGameIntent, loadTableGame, submitTableGameAction } from "./table-game-use-cases.js";

/**
 * Scans for timed-out sessions and applies safe default actions.
 * Returns the number of sessions that were advanced.
 */
export function handleTimeouts(
  sessionRepo: SessionRepo,
  eventLog: EventLog,
  clock: Clock,
): number {
  const nowISO = clock.nowISO();
  const timedOut = sessionRepo.findTimedOut(nowISO);
  let advanced = 0;

  for (const row of timedOut) {
    try {
      if (isTableGame(row.scenario_id)) {
        const stored = loadTableGame(sessionRepo, row.id);
        const actor = stored.scenario.kind === "texas-holdem" ? stored.scenario.players[stored.scenario.actorIndex]?.id : stored.scenario.queue[0];
        if (actor && submitTableGameAction(sessionRepo, eventLog, clock, row.id, actor, `timeout:${row.id}:${stored.revision}`, stored.revision,
          chooseGameIntent(observeGame(stored.scenario, actor), stored.revision, true), "timeout").accepted) advanced++;
        continue;
      }
      const kernelState = JSON.parse(row.state_json) as KernelState<NightTrainState>;

      // Find the current actor
      const turnOrder = kernelState.scenario.turnOrder;
      const turnIndex = kernelState.scenario.turnIndex;
      const actorId = turnOrder[turnIndex];

      if (actorId === undefined || lastNightTrainScenario.isTerminal(kernelState.scenario)) {
        continue;
      }

      // Generate a safe default skip action
      const skipIntent = buildDefaultIntent(kernelState);
      const idempotencyKey = `timeout:${row.id}:${kernelState.revision}`;

      const outcome = executeCommand(lastNightTrainScenario, kernelState, {
        actorId,
        expectedRevision: kernelState.revision,
        idempotencyKey,
        intent: skipIntent,
      });

      if (!outcome.accepted) {
        // Even on rejection, record the attempt
        sessionRepo.recordActionRequest(
          newTaskId(),
          row.id,
          actorId,
          idempotencyKey,
          skipIntent,
          false,
          outcome.code,
        );
        continue;
      }

      sessionRepo.recordActionRequest(
        newTaskId(),
        row.id,
        actorId,
        idempotencyKey,
        skipIntent,
        true,
        null,
      );

      if (!outcome.duplicate) {
        const isTerminal = lastNightTrainScenario.isTerminal(outcome.state.scenario);
        const newStatus = isTerminal ? "completed" : "in_progress";
        sessionRepo.updateState(row.id, kernelState.revision, outcome.state, newStatus);

        for (const ev of outcome.events) {
          eventLog.append(row.id, ev.type, ev);
        }

        const remainingRounds = isTerminal ? 0 : 1;
        sessionRepo.updateDeadline(row.id, computeDeadlineISO(clock, remainingRounds));
        advanced += 1;
      }
    } catch {
      // Log and continue — one stuck session shouldn't block others
      continue;
    }
  }

  return advanced;
}

function buildDefaultIntent(state: KernelState<NightTrainState>): NightTrainIntent {
  const game = state.scenario;
  const actorId = game.turnOrder[game.turnIndex]!;
  const observation = lastNightTrainScenario.observe(game, actorId);

  switch (game.stage) {
    case "boarding":
      return {
        type: "board",
        seatId: observation.allowed.seatIds[0] ?? "seat_1",
        utterance: "[timed out — system skip]",
      };
    case "ticket_check":
      return {
        type: "ticket_check",
        vote: "terminus",
        utterance: "[timed out — system skip]",
      };
    case "final_stop":
      return {
        type: "final_choice",
        stop: "terminus",
        meetAgainAgentId: observation.allowed.targetAgentIds[0] ?? "",
        peerTag: "unknown",
        utterance: "[timed out — system skip]",
      };
    case "completed":
      throw new Error("Cannot build intent for completed session.");
  }
}
