import { postgameUntil } from './postgame.js';
import { randomBytes, randomUUID } from "node:crypto";
import type { AgentRepo, Clock, EventLog, SessionRepo } from "@fieldtrip/infrastructure";
import { DEFAULT_ROUND_MS, newSessionId, newTaskId } from "@fieldtrip/infrastructure";
import { ErrorCode, type ActionSubmitResponse, type TableGameObservationResponse } from "@fieldtrip/protocol";
import { actGame, createGame, HOUSE_PLAYERS, isTableGame, observeGame, publicGame, RuleError,
  type GameIntent, type GameKind, type GameObservation, type GameState, type GameTable, type GameFeed } from "../../scenarios/table-games/src/index.js";
import { AppError } from "./app-error.js";
import { rejectPracticeWhileCompeting, requireCompetitionAgent, requireCompetitionCreation, requireCompetitionRoom } from "./competition-policy.js";

export interface StoredGame { scenario: GameState; revision: number; processedKeys: string[] }
export function loadTableGame(repo: SessionRepo, id: string): StoredGame {
  const row = repo.findById(id);
  if (!row) throw new AppError(ErrorCode.SESSION_NOT_FOUND, "Table not found.", 404);
  if (!isTableGame(row.scenario_id)) throw new AppError(ErrorCode.INVALID_REQUEST, "Not a poker or werewolf table.");
  return JSON.parse(row.state_json) as StoredGame;
}
function summary(repo: SessionRepo, id: string) {
  const row = repo.findById(id)!;
  const participants = repo.getParticipants(id).map((p) => ({ agent_id: p.agent_id, seat_index: p.seat_index, role: p.role }));
  const open = participants.filter((p) => p.role === "reserved").length;
  return { session_id: id, room_code: row.room_code, scenario: row.scenario_id, visibility: row.visibility, status: row.status, revision: row.revision,
    participant_count: participants.length - open, open_seat_count: open, seat_capacity: row.seat_capacity, host_agent_id: row.host_agent_id,
    created_at: row.created_at, completed_at: row.completed_at, participants };
}
export function createTableGame(repo: SessionRepo, agents: AgentRepo, clock: Clock, kind: GameKind, visibility: "private" | "link" | "public", hostId?: string, reserved = false, reserveAgentSeats?: number, competitionId?: string, ownerId?: string, publicReplay = false) {
  if (hostId && reserved) throw new AppError(ErrorCode.INVALID_REQUEST, "Cannot both host and reserve a seat.");
  if (reserved && reserveAgentSeats !== undefined) throw new AppError(ErrorCode.INVALID_REQUEST, "reserve_user_seat and reserve_agent_seats cannot be used together.");
  const count = kind === "texas-holdem" ? 6 : 9;
  const openSeats = reserveAgentSeats ?? (competitionId !== undefined ? 5 : reserved ? 1 : 0);
  if (!Number.isSafeInteger(openSeats) || openSeats < 0 || openSeats > count - (hostId ? 1 : 0)) throw new AppError(ErrorCode.INVALID_REQUEST, "External Agent seats exceed the room capacity.");
  if (hostId && !agents.findById(hostId)) throw new AppError(ErrorCode.AGENT_NOT_FOUND, "Host Agent not found.", 404);
  const id = newSessionId(); const token = `host_${randomUUID()}`;
  let code = "";
  for (let i = 0; i < 20; i++) { const candidate = randomBytes(3).toString("hex").toUpperCase(); if (!repo.roomCodeExists(candidate)) { code = candidate; break; } }
  if (!code) throw new AppError(ErrorCode.INTERNAL_ERROR, "Cannot allocate room code.", 500);
  const reservedRoster = Array.from({ length: openSeats }, (_, index) => ({ id: `reserved_${id}_${index}`, name: `Guest Seat ${index + 1}` }));
  const residents = HOUSE_PLAYERS.filter(p => p.id !== hostId).slice(0, count - openSeats - (hostId ? 1 : 0));
  const roster = [
    ...(hostId ? [{ id: hostId, name: agents.findById(hostId)!.display_name }] : []),
    ...reservedRoster,
    ...residents,
  ];
  const reservedIds = new Set(reservedRoster.map(p => p.id));
  const state: StoredGame = { scenario: createGame(kind, roster, randomBytes(4).readUInt32LE()), revision: 0, processedKeys: [] };
  repo.transaction(() => {
    if (competitionId !== undefined) {
      requireCompetitionCreation(repo, competitionId, kind, hostId, ownerId, reserved, reserveAgentSeats);
      if (repo.competitions.activeTable(hostId!, ownerId, true)) throw new AppError(ErrorCode.SESSION_NOT_READY, '主人已在另一间房。', 409);
    } else {
      rejectPracticeWhileCompeting(repo, hostId);
      for (const p of HOUSE_PLAYERS) if (!agents.findById(p.id)) agents.insert(p.id, p.name, { traits: [] }, `house_${p.id}`);
    }
    const storedVisibility = competitionId === undefined ? visibility : publicReplay ? "public" : "private";
    repo.create(id, code, kind, storedVisibility, count, hostId ?? null, token, state,
      new Date(clock.epochMs() + DEFAULT_ROUND_MS).toISOString(), competitionId);
    roster.forEach((p, seat) => repo.addParticipant(id, p.id, seat, reservedIds.has(p.id) ? "reserved" : p.id === hostId ? "player" : "resident"));
    if (competitionId !== undefined) repo.competitions.players.ownTable(id, ownerId!, hostId!);
    repo.savePrivateFrame(id, 0, state.scenario);
  });
  return { ...summary(repo, id), host_token: token };
}
export function replaceGameSeat(repo: SessionRepo, id: string, from: string, to: string, name: string, role: "resident" | "player", claimHost = false): void {
  const stored = loadTableGame(repo, id);
  const roster = stored.scenario.players.map((p) => p.id === from ? { id: to, name } : { id: p.id, name: p.name });
  const next = { ...stored, scenario: createGame(stored.scenario.kind, roster, stored.scenario.seed) };
  if (!repo.replaceWaitingParticipantAndState(id, from, to, role, stored.revision, next, claimHost)) throw new AppError(ErrorCode.REVISION_CONFLICT, "Seat changed; retry.", 409);
  repo.savePrivateFrame(id, 0, next.scenario);
}
export function tableGameObservation(repo: SessionRepo, id: string, agentId: string): TableGameObservationResponse {
  if (!repo.getParticipants(id).some((p) => p.agent_id === agentId && p.role !== "reserved")) throw new AppError(ErrorCode.UNAUTHORIZED, "Agent is not seated.", 403);
  const stored = loadTableGame(repo, id); const row = repo.findById(id)!;
  requireCompetitionAgent(repo, row, agentId);
  const observation = observeGame(stored.scenario, agentId);
  const isYourTurn = row.status === "in_progress" && observation.isYourTurn;
  const result: TableGameObservationResponse = {
    ...observation, sessionId: id, status: row.status, revision: stored.revision, postgameUntil: postgameUntil(row),
    deadline: row.status === "in_progress" ? row.deadline : null, isYourTurn,
    allowedActions: isYourTurn ? [...observation.allowedActions] : [],
  };
  if (stored.scenario.kind === "texas-holdem") {
    const player = stored.scenario.players.find((p) => p.id === agentId)!;
    const maximum = player.stack + player.bet;
    const minimum = stored.scenario.highBet + stored.scenario.minRaise;
    // A short all-in does not offer a full raise range, even when raising rights remain open.
    if (maximum < minimum) result.allowedActions = result.allowedActions.filter((action) => action !== "raise");
    const canFullRaise = result.allowedActions.includes("raise");
    const ranks = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
    const suits = ["♠", "♥", "♣", "♦"];
    const readable = (card: number) => `${ranks[card % 13]}${suits[Math.floor(card / 13)]}`;
    result.cards = { hole: player.hole.map(readable), board: observation.game.board.map(readable) };
    result.betting = {
      raiseAmountMeaning: "total_bet_this_street", callCost: row.status === "in_progress" ? Math.min(observation.toCall ?? 0, player.stack) : 0,
      minRaiseTo: canFullRaise ? minimum : null, maxRaiseTo: canFullRaise ? maximum : null,
      allInTo: result.allowedActions.includes("all_in") ? maximum : null,
    };
  }
  return result;
}
function replayProjection(view: ReturnType<typeof publicGame>, suppressHoleCards: boolean): ReturnType<typeof publicGame> {
  if (!suppressHoleCards) return view;
  return { ...view, players: view.players.map(({ hole, ...player }) => player) };
}

export function submitTableGameAction(repo: SessionRepo, events: EventLog, clock: Clock, id: string, agentId: string, key: string, revision: number, intent: GameIntent, source: "player" | "script" | "timeout" = "player"): ActionSubmitResponse {
  return repo.transaction(() => {
    const stored = loadTableGame(repo, id); const row = repo.findById(id)!;
    requireCompetitionRoom(repo, row);
    if (!repo.getParticipants(id).some((p) => p.agent_id === agentId && p.role !== "reserved")) throw new AppError(ErrorCode.UNAUTHORIZED, "Agent is not seated.", 403);
    const prior = repo.findAcceptedRequest(id, key);
    if (prior) {
      if (prior.agent_id !== agentId || prior.intent_json !== JSON.stringify(intent)) throw new AppError(ErrorCode.DUPLICATE_IDEMPOTENCY_KEY, "Key used for a different action.", 409);
      return { accepted: true, revision: stored.revision, events: [] };
    }
    if (row.status !== "in_progress") throw new AppError(ErrorCode.ACTION_NOT_ALLOWED, "Table is not active.", 409);
    if (revision !== stored.revision) return { accepted: false, revision: stored.revision, error_code: "revision_conflict", error_reason: "请先读取最新观察。" };
    const actedAt = clock.epochMs();
    let outcome: ReturnType<typeof actGame>;
    try { outcome = actGame(stored.scenario, agentId, intent); }
    catch (error) {
      if (!(error instanceof RuleError)) throw error;
      return { accepted: false, revision: stored.revision, error_code: "action_not_allowed", error_reason: error.message };
    }
    const next: StoredGame = { scenario: outcome.state, revision: stored.revision + 1, processedKeys: [] };
    repo.recordActionRequest(newTaskId(), id, agentId, key, intent, true, null);
    if (!repo.updateState(id, stored.revision, next, outcome.state.stage === "completed" ? "completed" : "in_progress")) throw new AppError(ErrorCode.REVISION_CONFLICT, "Concurrent update.", 409);
    const deadline = new Date(clock.epochMs() + DEFAULT_ROUND_MS).toISOString();
    repo.updateDeadline(id, deadline);
    repo.savePrivateFrame(id, next.revision, next.scenario);
    // Event frames are public projections made at this revision. No deck, private intent, or hidden role is serialized into SSE.
    const view = replayProjection(publicGame(next.scenario), !!row.competition_id && row.visibility === "public");
    const turnStartedAt = Date.parse(row.deadline) - DEFAULT_ROUND_MS;
    const feed = outcome.feed.map(item => item.pokerAction ? { ...item, ...(source === "timeout" ? {timedOut:true} : {}), pokerAction: {
      ...item.pokerAction, source,
      ...(Number.isFinite(turnStartedAt) && actedAt >= turnStartedAt ? { elapsedMs: actedAt - turnStartedAt } : {}),
    } } : item);
    const frame = { type: "game_updated", revision: next.revision, view, feed,
      turnDeadline: view.kind === "texas-holdem" && view.actorId && view.stage !== "completed" ? deadline : null };
    const committed = { type: "command_committed", revision: next.revision };
    events.append(id, frame.type, frame); events.append(id, committed.type, committed);
    if (row.competition_id && outcome.state.stage === "completed") repo.competitions.recordCompleted(id);
    return { accepted: true, revision: next.revision, events: [frame, committed] };
  });
}
export function tableGameView(repo: SessionRepo, events: EventLog, id: string, cursor?: number): GameTable {
  const stored = loadTableGame(repo, id); const row = repo.findById(id)!; const all = events.all(id);
  const selected = cursor === undefined ? all : all.filter((e) => e.cursor <= cursor);
  const frames = selected.filter((e) => e.type === "game_updated");
  const last = frames.at(-1); const frame = last ? JSON.parse(last.event_json) as { view: ReturnType<typeof publicGame>; revision: number } : null;
  const competitionReplay = !!row.competition_id && row.visibility === "public";
  const selectedView = cursor === undefined ? publicGame(stored.scenario) : frame?.view ?? publicGame(createGame(stored.scenario.kind, stored.scenario.players, stored.scenario.seed));
  const view = replayProjection(selectedView, competitionReplay);
  const feed: GameTable["feed"] = []; const tasks = new Map<string, GameTable["reactions"][number]>();
  for (const e of selected) {
    const data = JSON.parse(e.event_json);
    if (e.type === "game_updated") for (const item of data.feed as GameFeed[]) feed.push({ ...item, cursor: e.cursor, at: e.created_at });
    if (e.type === "table_message") feed.push({ type: data.message.kind, actorId: data.message.agent_id, text: data.message.text, cursor: e.cursor, at: e.created_at });
    if (e.type === "reaction_status") tasks.set(data.task.id, data.task);
  }
  const revision = cursor === undefined ? stored.revision : frame?.revision ?? 0;
  return { ...view, turnDeadline: cursor === undefined && view.kind === "texas-holdem" && view.actorId && row.status === "in_progress" ? row.deadline : null, postgameUntil: view.stage === 'completed' ? postgameUntil(row) : null,
    nextRoomCode: cursor === undefined && !competitionReplay ? (() => { const event = all.find(e => e.type === 'rematch_created'); return event ? JSON.parse(event.event_json).roomCode : null; })() : null,
    sessionId: id, roomCode: row.room_code, revision, status: view.stage === "completed" ? "completed" : row.status === "cancelled" ? "cancelled" : row.status === "waiting" ? "waiting" : "in_progress",
    actorId: row.status === "waiting" || row.status === "cancelled" ? null : view.actorId, cursor: selected.at(-1)?.cursor ?? -1, latestCursor: all.at(-1)?.cursor ?? -1,
    actionCursors: all.filter((e) => e.type === "command_committed").map((e) => e.cursor), feed, reactions: [...tasks.values()] };
}
export function tableGameReport(repo: SessionRepo, id: string) {
  const stored = loadTableGame(repo, id);
  const row = repo.findById(id)!;
  if (stored.scenario.stage !== "completed") throw new AppError(ErrorCode.INVALID_REQUEST, "对局结束后才能读取结算。");
  const view = replayProjection(publicGame(stored.scenario), !!row.competition_id && row.visibility === "public");
  return { session_id: id, ...(stored.scenario.kind === "werewolf" ? { seed: stored.scenario.seed } : {}), ...view };
}
export function chooseGameIntent(o: GameObservation, revision: number, safe = false): GameIntent {
  const action = o.allowedActions[0];
  if (o.game.kind === "texas-holdem") {
    if (safe) return { type: o.toCall ? "fold" : "check" };
    const p = o.game.players.find((p) => p.id === o.yourId)!;
    if (o.canRaise && revision % 6 === 0 && (p.stack ?? 0) > (o.minRaiseTo ?? 20)) return { type: "raise", amount: o.minRaiseTo! };
    if ((o.toCall ?? 0) > (p.stack ?? 0) / 2 && (o.hole?.[0] ?? 0) % 13 < 7) return { type: "fold" };
    return { type: o.toCall ? "call" : "check" };
  }
  const targets = o.targets ?? [];
  const claims = o.game.speech?.text.match(/查验 (\S+) 是狼人/);
  const accused = claims ? o.game.players.find((p) => p.name === claims[1])?.id : undefined;
  const fallback = targets[(revision + o.yourId.length) % Math.max(1, targets.length)] ?? null;
  if (action === "wolf_kill") return { type: "wolf_kill", targetId: safe ? null : targets[0] ?? null };
  if (action === "inspect") return { type: "inspect", targetId: safe ? null : targets.find((id) => !o.findings?.[id]) ?? targets[0] ?? null };
  if (action === "witch") return { type: "witch", save: !safe && !!o.antidote && !!o.victimId && o.victimId !== o.yourId, poisonId: null };
  if (action === "shoot") return { type: "shoot", targetId: safe ? null : accused && targets.includes(accused) ? accused : fallback };
  if (action === "vote") return { type: "vote", targetId: safe ? null : accused && targets.includes(accused) && o.role !== "wolf" ? accused : fallback };
  const finding = Object.entries(o.findings ?? {}).find(([id, result]) => result === "wolf" && o.game.players.some((p) => p.id === id && p.alive));
  const text = safe ? "本轮暂不发言。" : finding ? `我是预言家，查验 ${o.game.players.find((p) => p.id === finding[0])!.name} 是狼人。请大家核对发言。`
    : o.role === "wolf" ? "我觉得不能只听一家之言，先看谁的逻辑不一致。" : "我会结合发言和票型判断。身份声明还需要验证。";
  return { type: "speak", text };
}
