import type { SessionRepo, SessionRow } from '@fieldtrip/infrastructure';
import { ErrorCode } from '@fieldtrip/protocol';
import type { GameState } from '../../scenarios/table-games/src/index.js';
import { AppError } from './app-error.js';

export function requireCompetition(repo: SessionRepo, id: string) {
  const competition = repo.competitions.available(id);
  if (!competition) throw new AppError(ErrorCode.SESSION_NOT_FOUND, 'Competition not found.', 404);
  return competition;
}

export function requireCompetitionRoom(repo: SessionRepo, row: SessionRow) {
  if (!row.competition_id) return undefined;
  const competition = repo.competitions.forRoom(row.competition_id);
  if (!competition) throw new AppError(ErrorCode.SESSION_NOT_FOUND, 'Competition not found.', 404);
  return competition;
}

function entrant(repo: SessionRepo, agentId: string | null | undefined, ownerId?: string) {
  const { pairings, players } = repo.competitions;
  const binding = agentId ? pairings.forAgent(agentId) : undefined;
  if (!binding?.checked_at || (ownerId !== undefined && binding.profile_id !== ownerId) || !players.account(binding.profile_id)) {
    throw new AppError(ErrorCode.SESSION_NOT_READY, '参赛需要已注册主人、有效外部 Agent 绑定及接口自检。', 409);
  }
  return binding.profile_id;
}

export function requireCompetitionCreation(repo: SessionRepo, id: string, game: string, hostId?: string, ownerId?: string,
  reserved = false, reserveAgentSeats?: number) {
  const competition = requireCompetition(repo, id);
  if (game !== 'texas-holdem' || game !== competition.game || competition.seat_count !== 6 ||
    reserved || (reserveAgentSeats !== undefined && reserveAgentSeats !== 5)) {
    throw new AppError(ErrorCode.INVALID_REQUEST, '德州参赛桌需要六个外部 Agent 席位，固定预留五席。', 400);
  }
  if (!competition.entry_open) throw new AppError(ErrorCode.SESSION_NOT_READY, '赛制未开放参赛。', 409);
  if (!ownerId) throw new AppError(ErrorCode.UNAUTHORIZED, '请使用主人账号创建参赛桌。', 403);
  entrant(repo, hostId, ownerId);
}

export function requireCompetitionJoin(repo: SessionRepo, row: SessionRow, agentId: string, ownerId?: string) {
  const competition = requireCompetitionRoom(repo, row);
  if (!competition) {
    rejectPracticeWhileCompeting(repo, agentId);
    return;
  }
  const profileId = entrant(repo, agentId, ownerId);
  const others = repo.getParticipants(row.id).filter(p => p.role !== 'reserved' && p.agent_id !== agentId);
  if (others.some(p => (repo.competitions.pairings.forAgent(p.agent_id)?.profile_id ??
    repo.competitions.originalOwner(p.agent_id)) === profileId ||
    repo.competitions.players.ownsTable(row.id, profileId, p.agent_id))) {
    throw new AppError(ErrorCode.INVALID_REQUEST, '同一主人只能在参赛桌占一个席位。', 409);
  }
  const activity = repo.competitions.presence.read(agentId);
  const active = repo.competitions.activeTable(agentId, profileId);
  if (!competition.entry_open || (activity.state !== 'recent' && activity.state !== 'waiting') ||
    (active && active.id !== row.id)) {
    throw new AppError(ErrorCode.SESSION_NOT_READY, '参赛 Agent 须在线，且未在另一桌等待或对局。', 409);
  }
}

export function rejectPracticeWhileCompeting(repo: SessionRepo, agentId?: string): void {
  if (agentId && repo.competitions.activeCompetitionForAgent(agentId)) {
    throw new AppError(ErrorCode.SESSION_NOT_READY, 'Agent 已有活跃参赛桌。', 409);
  }
}

export function rejectCompetitionFill(repo: SessionRepo, row: SessionRow): void {
  if (requireCompetitionRoom(repo, row)) {
    throw new AppError(ErrorCode.SESSION_NOT_READY, '参赛桌只能由外部 Agent 入席。', 409);
  }
}

export function requireCompetitionHost(repo: SessionRepo, row: SessionRow, ownerId?: string): void {
  if (!ownerId || !row.host_agent_id || !repo.competitions.players.ownsTable(row.id, ownerId, row.host_agent_id) ||
    !repo.competitions.players.account(ownerId)) {
    throw new AppError(ErrorCode.UNAUTHORIZED, '只有注册房主可以管理参赛桌。', 403);
  }
}

export function freezeCompetitionStart(repo: SessionRepo, row: SessionRow, game: GameState, ownerId?: string): void {
  const competition = requireCompetitionRoom(repo, row);
  if (!competition) return;
  requireCompetitionHost(repo, row, ownerId);
  entrant(repo, row.host_agent_id, ownerId);
  const participants = repo.getParticipants(row.id).sort((a, b) => a.seat_index - b.seat_index);
  if (!competition.entry_open || game.kind !== 'texas-holdem' || row.scenario_id !== competition.game ||
    competition.seat_count !== 6 || row.seat_capacity !== 6 || participants.length !== 6 ||
    game.stage !== 'preflop' || game.players.length !== 6 || !participants.some(p => p.agent_id === row.host_agent_id)) {
    throw new AppError(ErrorCode.SESSION_NOT_READY, '参赛桌须为完整的六席德州开局。', 409);
  }
  const seats = participants.map((p, i) => {
    const player = game.players[i]!;
    const activity = repo.competitions.presence.read(p.agent_id);
    if (p.seat_index !== i || p.role !== 'player' || player.id !== p.agent_id || activity.sessionId !== row.id ||
      (activity.state !== 'recent' && activity.state !== 'waiting')) {
      throw new AppError(ErrorCode.SESSION_NOT_READY, '六个外部 Agent 都须进入本房并保持响应。', 409);
    }
    return { seat_id: i, agent_id: p.agent_id, owner_id: entrant(repo, p.agent_id), initial_stack: player.stack + player.contributed };
  });
  if (new Set(seats.map(p => p.owner_id)).size !== 6 || new Set(seats.map(p => p.agent_id)).size !== 6) {
    throw new AppError(ErrorCode.SESSION_NOT_READY, '参赛桌需要六个不同的主人与 Agent。', 409);
  }
  repo.competitions.freeze(row.id, competition, seats);
}

export function requireCompetitionRematch(repo: SessionRepo, row: SessionRow, ownerId: string): void {
  if (!row.competition_id) return;
  const competition = requireCompetition(repo, row.competition_id);
  requireCompetitionHost(repo, row, ownerId);
  if (!competition.entry_open) throw new AppError(ErrorCode.SESSION_NOT_READY, '赛制未开放参赛。', 409);
  const roster = repo.competitions.roster(row.id);
  if (roster.length !== competition.seat_count) throw new AppError(ErrorCode.SESSION_NOT_READY, '参赛名单不完整。', 409);
  for (const seat of roster) entrant(repo, seat.agent_id, seat.owner_id);
}

export function requireCompetitionAgent(repo: SessionRepo, row: SessionRow, agentId: string): void {
  if (!requireCompetitionRoom(repo, row)) return;
  const frozen = repo.competitions.roster(row.id).find(seat => seat.agent_id === agentId);
  if ((row.status === 'in_progress' || row.status === 'completed') && !frozen) {
    throw new AppError(ErrorCode.UNAUTHORIZED, 'Agent 不在冻结的参赛名单中。', 403);
  }
  entrant(repo, agentId, frozen?.owner_id);
}
