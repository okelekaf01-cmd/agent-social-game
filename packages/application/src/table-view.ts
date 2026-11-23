import { createKernelState, replay, type KernelEvent } from "@fieldtrip/game-kernel";
import { createNightTrainState, lastNightTrainScenario, type NightTrainEvent } from "@fieldtrip/last-night-train";
import type { EventLog, SessionRepo } from "@fieldtrip/infrastructure";
import type { ReactionTask, TableFeedEntry, TableMessage, TableSnapshot } from "@fieldtrip/protocol";
import { getSessionState } from "./session-use-cases.js";
import { isHouseResident } from "./resident-policy.js";

export function buildTableView(sessions: SessionRepo, events: EventLog, sessionId: string, cursor?: number): TableSnapshot {
  const current = getSessionState(sessions, sessionId);
  const row = sessions.findById(sessionId)!;
  const all = events.all(sessionId);
  const latestCursor = all.at(-1)?.cursor ?? -1;
  const selected = cursor === undefined ? all : all.filter((e) => e.cursor <= cursor);
  const initial = createKernelState(createNightTrainState(sessionId, current.scenario.players.map((p) => ({ id: p.id, name: p.name })), current.scenario.seed));
  const state = cursor === undefined ? current : replay(lastNightTrainScenario, initial,
    selected.filter((e) => e.type === "scenario_event" || e.type === "command_committed")
      .map((e) => JSON.parse(e.event_json) as KernelEvent<NightTrainEvent>));
  const feed: TableFeedEntry[] = [];
  const tasks = new Map<string, ReactionTask>();
  for (const ev of selected) {
    const data = JSON.parse(ev.event_json);
    if (ev.type === "table_message") {
      const message = data.message as TableMessage;
      feed.push({ cursor: ev.cursor, at: ev.created_at, type: message.kind, agentId: message.agent_id, text: message.text, message });
    } else if (ev.type === "reaction_status") {
      const task = data.task as ReactionTask;
      tasks.set(task.id, task);
      feed.push({ cursor: ev.cursor, at: ev.created_at, type: "reaction", agentId: task.agent_id, task });
    } else if (ev.type === "scenario_event") {
      const action = data.event as NightTrainEvent;
      if (action.type === "turn_advanced") continue;
      feed.push({ cursor: ev.cursor, at: ev.created_at, type: action.type,
        ...("agentId" in action ? { agentId: action.agentId } : {}),
        ...("fromAgentId" in action ? { agentId: action.fromAgentId, targetId: action.toAgentId } : {}),
        ...("text" in action ? { text: action.text } : {}),
        ...("seatId" in action ? { value: action.seatId } : {}),
        ...("vote" in action ? { value: action.vote } : {}),
        ...("stop" in action ? { value: action.stop, targetId: action.meetAgainAgentId } : {}),
        ...("stage" in action && action.type === "stage_advanced" ? { value: action.stage } : {}),
        ...("clueId" in action ? { value: state.scenario.clues.find((c) => c.id === action.clueId)?.text } : {}),
        ...("itemId" in action ? { value: action.itemId } : {}),
      });
    }
  }
  const game = state.scenario;
  const participants = sessions.getParticipants(sessionId);
  return {
    sessionId, roomCode: row.room_code, status: cursor === undefined ? row.status : game.stage === "completed" ? "completed" : "in_progress",
    stage: game.stage, revision: state.revision, cursor: selected.at(-1)?.cursor ?? -1, latestCursor,
    actionCursors: all.filter((e) => e.type === "command_committed").map((e) => e.cursor),
    currentActorId: row.status === "waiting" || game.stage === "completed" ? null : game.turnOrder[game.turnIndex] ?? null,
    players: game.players.map((p) => ({ id: p.id, name: p.name, seatId: p.seatId,
      runtime: participants.find((a) => a.agent_id === p.id)?.role === "reserved" ? "reserved" : isHouseResident(p.id) ? "script" : "external",
      itemCount: game.items.filter((i) => i.ownerId === p.id).length,
      vote: game.routeVotes[p.id] ?? null, finalStop: p.finalStop })),
    items: game.items.map(({ id, label, kind, ownerId }) => ({ id, label, kind, ownerId })),
    publicClues: game.clues.filter((c) => game.publicClueIds.includes(c.id)).map(({ id, text, ownerId }) => ({ id, text, ownerId })),
    feed, reactions: [...tasks.values()],
    result: game.stage === "completed" ? (() => {
      const result = lastNightTrainScenario.buildResult(game);
      return { routeVoteWinner: result.routeVoteWinner, agents: result.agents.map(({ agentId, finalStop, arrived, objective, objectiveCompleted, mutualConnectionIds }) => ({ agentId, finalStop, arrived, objective, objectiveCompleted, mutualConnectionIds })) };
    })() : null,
  };
}
