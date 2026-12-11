import type { PlayerRow } from '@fieldtrip/infrastructure';
import type { PlayerRoom } from '@fieldtrip/protocol';
import { ErrorCode } from '@fieldtrip/protocol';
import { AppError } from '../../../../packages/application/src/app-error.js';
import { isTableGame } from '../../../../packages/scenarios/table-games/src/index.js';
import type { AppDeps } from '../app.js';
import { joinSessionByRoomCode } from '@fieldtrip/application';
import { requireCompetitionJoin, requireCompetitionRoom } from '../../../../packages/application/src/competition-policy.js';

export function joinPlayerRoom(deps: AppDeps, owner: PlayerRow, code: string): PlayerRoom {
  const connection = deps.pairingRepo.connection(owner.id);
  if (!connection?.checked_at) throw new AppError(ErrorCode.INVALID_REQUEST, '请在“我的 Agent”连接个人 Agent 并完成自检，再加入朋友的房间。', 409);
  const room = playerRoom(deps, owner, code);
  if (room.seated) {
    requireCompetitionJoin(deps.sessionRepo, deps.sessionRepo.findById(room.sessionId)!, connection.agent_id, owner.id);
    return room;
  }
  if (room.status !== 'waiting' || !room.seats.some(s => s.role === 'reserved')) throw new AppError(ErrorCode.SESSION_NOT_READY, '房间已经开场或没有空位，请联系房主另开一桌。', 409);
  const active = deps.db.prepare(`SELECT s.id FROM sessions s JOIN session_participants p ON p.session_id=s.id
    WHERE p.agent_id=? AND s.status IN ('waiting','in_progress') AND s.id<>?`).get(connection.agent_id, room.sessionId);
  if (active) throw new AppError(ErrorCode.INVALID_REQUEST, '你的 Agent 已经在另一间房，请先完成当前对局。', 409);
  joinSessionByRoomCode(deps.sessionRepo, deps.agentRepo, code, connection.agent_id, owner.id);
  return playerRoom(deps, owner, code);
}

export function playerRoom(deps: AppDeps, owner: PlayerRow, code: string): PlayerRoom {
  const row = deps.sessionRepo.findByRoomCode(code.toUpperCase());
  if (!row || !isTableGame(row.scenario_id)) throw new AppError(ErrorCode.ROOM_NOT_FOUND, '没有找到这间房，请核对房间码。', 404);
  const competition = requireCompetitionRoom(deps.sessionRepo, row);
  const connection = deps.pairingRepo.connection(owner.id), agentId = connection?.agent_id ?? owner.agent_id;
  const seats: PlayerRoom['seats'] = deps.sessionRepo.getParticipants(row.id).sort((a, b) => a.seat_index - b.seat_index).map(p => {
    let state: PlayerRoom['seats'][number]['state'] = p.role === 'reserved' ? 'open' : p.role === 'resident' ? 'script' : 'waiting_for_agent';
    const agent = deps.agentRepo.findById(p.agent_id);
    if (p.role === 'player') {
      const personal = JSON.parse(agent?.public_profile_json ?? '{}').traits?.includes('personal_agent');
      const binding = deps.pairingRepo.forAgent(p.agent_id), activity = deps.presenceRepo.read(p.agent_id);
      if (personal && (!binding || !binding.checked_at)) state = 'disconnected';
      else if (['recent', 'waiting'].includes(activity.state) && activity.sessionId === row.id) state = 'ready';
    }
    return { index: p.seat_index, agentId: p.agent_id, name: p.role === 'reserved' ? '等待朋友的 Agent' : agent?.display_name ?? 'Agent', role: p.role, state };
  });
  const seated = seats.some(p => p.agentId === agentId && p.role !== 'reserved');
  // The creator can still cancel a waiting room after disconnecting its Agent.
  const createdHere = !!row.host_agent_id && deps.playerRepo.ownsTable(row.id, owner.id, row.host_agent_id);
  const isHost = createdHere || (row.host_agent_id === agentId && !!connection);
  const open = seats.filter(p => p.state === 'open').length, unready = seats.filter(p => p.role === 'player' && p.state !== 'ready');
  const startBlockReason = row.status !== 'waiting' ? '这局已经开始或结束。' : open ? `还有 ${open} 个空位，${competition ? '等待外部 Agent 加入。' : '等待朋友加入或用脚本补齐。'}`
    : unready.length ? `等待 ${unready.map(p => p.name).join('、')} 进入本房间并保持响应。` : '';
  return { sessionId: row.id, roomCode: row.room_code, kind: row.scenario_id, status: row.status, seatCapacity: row.seat_capacity,
    competitionId: row.competition_id,
    ...(competition ? { publicReplay: row.visibility === 'public' } : {}),
    myAgentId: agentId, seated, isHost, canJoin: row.status === 'waiting' && !seated && open > 0 && !!connection?.checked_at,
    canStart: isHost && !startBlockReason, startBlockReason, seats };
}

export function requireRoomHost(room: PlayerRoom): void {
  if (!room.isHost) throw new AppError(ErrorCode.UNAUTHORIZED, '只有房主可以管理这间房。', 403);
  if (room.status !== 'waiting') throw new AppError(ErrorCode.INVALID_REQUEST, '这局已经开始，不能再修改等待房间。', 409);
}
