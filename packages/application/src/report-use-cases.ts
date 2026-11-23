import { type KernelState } from "@fieldtrip/game-kernel";
import {
  lastNightTrainScenario,
  type NightTrainState,
} from "@fieldtrip/last-night-train";
import type { SessionRepo } from "@fieldtrip/infrastructure";
import { ErrorCode } from "@fieldtrip/protocol";
import { AppError } from "./app-error.js";
import { isTableGame } from "../../scenarios/table-games/src/index.js";
import { tableGameReport } from "./table-game-use-cases.js";

export function buildReport(
  sessionRepo: SessionRepo,
  sessionId: string,
) {
  const row = sessionRepo.findById(sessionId);
  if (!row) {
    throw new AppError(
      ErrorCode.SESSION_NOT_FOUND,
      `Session ${sessionId} not found.`,
      404,
    );
  }
  if (row.status !== "completed") {
    throw new AppError(
      ErrorCode.INVALID_REQUEST,
      "Report is only available for completed sessions.",
    );
  }

  if (isTableGame(row.scenario_id)) return tableGameReport(sessionRepo, sessionId);

  const kernelState = JSON.parse(row.state_json) as KernelState<NightTrainState>;
  const result = lastNightTrainScenario.buildResult(kernelState.scenario);

  return {
    session_id: result.sessionId,
    seed: result.seed,
    route_vote_winner: result.routeVoteWinner,
    agents: result.agents.map((a) => ({
      agent_id: a.agentId,
      final_stop: a.finalStop,
      arrived: a.arrived,
      objective: a.objective,
      objective_completed: a.objectiveCompleted,
      final_item_ids: a.finalItemIds,
      mutual_connection_ids: a.mutualConnectionIds,
    })),
    transfers: result.transfers.map((t) => ({
      item_id: t.itemId,
      from_agent_id: t.fromAgentId,
      to_agent_id: t.toAgentId,
      stage: t.stage,
    })),
    shared_clues: result.sharedClues.map((s) => ({
      clue_id: s.clueId,
      by_agent_id: s.byAgentId,
      stage: s.stage,
    })),
  };
}
