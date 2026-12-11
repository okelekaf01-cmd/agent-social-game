import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod/v4';
import { fillMissingSeats, startSession, tableGameView } from '@fieldtrip/application';
import { createTableGame, replaceGameSeat } from '../../../../packages/application/src/table-game-use-cases.js';
import { AppError } from '../../../../packages/application/src/app-error.js';
import { ErrorCode, type PlayerProfile, type SeatView } from '@fieldtrip/protocol';
import { createGame, observeGame, type GameState } from '../../../../packages/scenarios/table-games/src/index.js';
import { loadTableGame } from '../../../../packages/application/src/table-game-use-cases.js';
import type { PlayerRow } from '@fieldtrip/infrastructure';
import type { AppDeps } from '../app.js';
import { joinPlayerRoom, playerRoom, requireRoomHost } from './player-room.js';
import { requireCompetition, requireCompetitionAgent, requireCompetitionCreation, requireCompetitionHost, requireCompetitionRematch, requireCompetitionRoom } from '../../../../packages/application/src/competition-policy.js';
export const cookieName = 'tavern_player';
declare module 'fastify' {
  interface FastifyInstance {
    publicWebOrigin?: string;
  }
}
export function playerToken(request: FastifyRequest): string {
  return request.headers.cookie?.split(';').map(c => c.trim()).find(c => c.startsWith(cookieName + '='))?.slice(cookieName.length + 1) || '';
}
export function playerAccount(deps: AppDeps, request: FastifyRequest): PlayerRow {
  assertPlayerOrigin(request);
  const row = deps.playerRepo.findByToken(playerToken(request));
  if (!row) throw new AppError(ErrorCode.UNAUTHORIZED, '请先进入自己的酒馆身份。', 401); return row;
}
export function loggedInPlayer(deps: AppDeps, request: FastifyRequest): PlayerRow {
  const row=playerAccount(deps,request);
  if(!deps.playerRepo.account(row.id))throw new AppError(ErrorCode.UNAUTHORIZED,'请先登录账号。',401);
  return row;
}
export function assertPlayerOrigin(request: FastifyRequest): void {
  const origin = request.headers.origin;
  const configuredOrigin = request.server.publicWebOrigin;
  const allowed = new Set(configuredOrigin ? [configuredOrigin] : [
    `${request.protocol}://${request.headers.host}`, 'http://127.0.0.1:5174', 'http://localhost:5174',
    ...(process.env.PLAYER_WEB_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean),
  ]);
  if (request.headers['sec-fetch-site'] === 'cross-site' || (origin && !allowed.has(origin))) {
    throw new AppError(ErrorCode.UNAUTHORIZED, '请从酒馆页面管理自己的身份与 Agent。', 403);
  }
}
export function playerProfile(deps: AppDeps, row: PlayerRow): PlayerProfile {
  const connection = deps.pairingRepo.connection(row.id), agentId = connection?.agent_id ?? row.agent_id;
  const account = deps.playerRepo.account(row.id);
  return { id: row.id, displayName: row.display_name, agentId, agentName: deps.agentRepo.findById(agentId)!.display_name, mode: connection ? 'external' : 'demo', account: account ? { username: account.username } : null };
}
// Guests keep a local identity; registration upgrades the same profile to a cross-device account.
export function playerRoutes(app: FastifyInstance, deps: AppDeps): void {
  app.put('/v1/player/table-portrait', { bodyLimit: 40000 }, async request => {
    const owner = loggedInPlayer(deps,request);
    const body = z.object({ agentId:z.string().max(128), rgb:z.string().length(36864).regex(/^[A-Za-z0-9+/]+$/).nullable() }).strict().parse(request.body);
    if (playerProfile(deps,owner).agentId !== body.agentId) throw new AppError(ErrorCode.UNAUTHORIZED,'只能编辑自己的牌桌头像。',403);
    if (body.rgb === null) deps.db.prepare('DELETE FROM table_portraits WHERE profile_id=?').run(owner.id);
    else deps.db.prepare('INSERT INTO table_portraits(profile_id,rgb) VALUES (?,?) ON CONFLICT(profile_id) DO UPDATE SET rgb=excluded.rgb')
      .run(owner.id,Buffer.from(body.rgb,'base64'));
    return {saved:true};
  });
  app.get('/v1/table-portraits/:agentId',async (request,reply) => {
    const {agentId}=z.object({agentId:z.string().min(1).max(128)}).parse(request.params);
    const row=deps.db.prepare(`SELECT rgb FROM table_portraits WHERE profile_id=COALESCE(
      (SELECT profile_id FROM agent_connections WHERE agent_id=? AND expires_at>?),
      (SELECT id FROM player_profiles WHERE agent_id=?))`).get(agentId,deps.clock.nowISO(),agentId) as {rgb:Buffer}|undefined;
    reply.header('Cache-Control','no-store');
    return {rgb:row?.rgb.toString('base64') ?? null};
  });
  app.post('/v1/player/profile', async (request, reply) => {
    assertPlayerOrigin(request);
    let row = deps.playerRepo.findByToken(playerToken(request));
    if (!row) {
      const id = `player_${randomUUID()}`, agentId = `demo_${randomUUID()}`, cookie = randomBytes(32).toString('hex');
      deps.sessionRepo.transaction(() => {
        deps.agentRepo.insert(agentId, '我的 Agent', { traits: ['local_demo'] }, randomBytes(32).toString('hex'));
        deps.playerRepo.insert(id, '酒馆来客', agentId, cookie, deps.clock.nowISO());
      });
      row = deps.playerRepo.findByToken(cookie)!;
      reply.header('Set-Cookie', `${cookieName}=${cookie}; Path=/v1/player; HttpOnly; SameSite=Strict; Max-Age=31536000${request.protocol === 'https' ? '; Secure' : ''}`);
    }
    reply.header('Cache-Control', 'no-store'); return playerProfile(deps, row);
  });
  app.get('/v1/player/profile', async (request, reply) => { reply.header('Cache-Control', 'no-store'); return playerProfile(deps, playerAccount(deps, request)); });
  app.post('/v1/player/sessions', async (request) => {
    const owner = playerAccount(deps, request);
    const { kind, reserve_agent_seats, competition_id, public_replay } = z.object({ kind: z.enum(['texas-holdem', 'werewolf']),
      reserve_agent_seats: z.number().int().min(0).max(8).optional(), competition_id: z.string().min(1).max(100).optional(),
      public_replay: z.boolean().default(false) }).parse(request.body);
    if (public_replay && !competition_id) throw new AppError(ErrorCode.INVALID_REQUEST, 'public_replay is only supported on competition tables.');
    return deps.sessionRepo.transaction(() => {
      const connection = deps.pairingRepo.connection(owner.id);
      const agentId = connection?.agent_id ?? owner.agent_id;
      if (competition_id !== undefined && !deps.sessionRepo.competitions.internalEnabled) requireCompetition(deps.sessionRepo, competition_id);
      const active = deps.sessionRepo.competitions.activeTable(agentId, owner.id, competition_id !== undefined);
      if (active && (active.scenario_id !== kind || active.competition_id !== (competition_id ?? null))) {
        throw new AppError(ErrorCode.INVALID_REQUEST, '主人已在另一间房，请先完成当前对局。', 409);
      }
      if (competition_id !== undefined) {
        requireCompetitionCreation(deps.sessionRepo, competition_id, kind, agentId, owner.id, false, reserve_agent_seats);
        if (active) requireCompetitionHost(deps.sessionRepo, active, owner.id);
        if (active && (active.visibility === 'public') !== public_replay) {
          throw new AppError(ErrorCode.INVALID_REQUEST, '当前参赛房间已固定回放权限。', 409);
        }
      } else if (connection && !connection.checked_at) {
        throw new AppError(ErrorCode.INVALID_REQUEST, '请让个人 Agent 先完成接口自检。', 409);
      }
      if (active) {
        return { session_id: active.id, room_code: active.room_code, agent_id: agentId, competitionId: active.competition_id };
      }
      const room = createTableGame(deps.sessionRepo, deps.agentRepo, deps.clock, kind, 'public', agentId, false,
        reserve_agent_seats ?? (kind === 'werewolf' ? 8 : 5), competition_id, owner.id, public_replay);
      // Only this explicitly created demo Agent is driven by the local scripted runner.
      if (!connection) deps.db.prepare("UPDATE session_participants SET role = 'resident' WHERE session_id = ? AND agent_id = ?").run(room.session_id, agentId);
      if (competition_id === undefined) deps.playerRepo.ownTable(room.session_id, owner.id, agentId);
      return { session_id: room.session_id, room_code: room.room_code, agent_id: agentId, competitionId: competition_id ?? null };
    });
  });
  const roomCode = (request: FastifyRequest) => z.object({ code: z.string().regex(/^[a-fA-F0-9]{6}$/) }).parse(request.params).code.toUpperCase();
  app.get('/v1/player/rooms/:code', async (request, reply) => {
    reply.header('Cache-Control', 'no-store'); return playerRoom(deps, playerAccount(deps, request), roomCode(request));
  });
  app.post('/v1/player/rooms/:code/rematch', async request => {
    const owner = playerAccount(deps, request), code = roomCode(request);
    const result = deps.sessionRepo.transaction(() => {
      const room = playerRoom(deps, owner, code);
      if (!room.isHost) throw new AppError(ErrorCode.UNAUTHORIZED, '只有房主可以再开一桌。', 403);
      if (room.status !== 'completed') throw new AppError(ErrorCode.INVALID_REQUEST, '本局结束后才能再开。', 409);
      const old = deps.sessionRepo.findById(room.sessionId)!;
      requireCompetitionRematch(deps.sessionRepo, old, owner.id);
      const previous = deps.eventLog.all(room.sessionId).find(e => e.type === 'rematch_created');
      if (previous) return { room: playerRoom(deps, owner, JSON.parse(previous.event_json).roomCode), event: null };
      const seats = deps.sessionRepo.getParticipants(room.sessionId).sort((a, b) => a.seat_index - b.seat_index);
      // Never put an Agent in two active rooms. Friends who moved on leave an open seat.
      const busy = (id: string) => deps.db.prepare("SELECT s.id FROM sessions s JOIN session_participants p ON p.session_id=s.id WHERE p.agent_id=? AND s.status IN ('waiting','in_progress')").get(id);
      const revoked = (id: string) => { const agent = deps.agentRepo.findById(id); return !agent || JSON.parse(agent.public_profile_json).traits?.includes('personal_agent') && !deps.pairingRepo.forAgent(id); };
      if (!old.host_agent_id || old.host_agent_id !== room.myAgentId || revoked(old.host_agent_id)) throw new AppError(ErrorCode.UNAUTHORIZED, '房主 Agent 的连接已失效，请重新连接后建房。', 403);
      if (busy(old.host_agent_id) || (old.competition_id && seats.some(p => busy(p.agent_id)))) {
        throw new AppError(ErrorCode.INVALID_REQUEST, '再开名单中有 Agent 已在另一间房。', 409);
      }
      const created = createTableGame(deps.sessionRepo, deps.agentRepo, deps.clock, room.kind, old.visibility, old.host_agent_id,
        false, room.seatCapacity - 1, old.competition_id ?? undefined, owner.id);
      const fresh = deps.sessionRepo.getParticipants(created.session_id).sort((a,b) => a.seat_index-b.seat_index);
      const host = seats.find(p => p.agent_id === old.host_agent_id)!;
      if (host.role === 'resident') deps.db.prepare("UPDATE session_participants SET role='resident' WHERE session_id=? AND agent_id=?").run(created.session_id, host.agent_id);
      seats.filter(p => p.agent_id !== old.host_agent_id).forEach((p, i) => {
        if (p.role === 'reserved' || p.role === 'player' && (busy(p.agent_id) || revoked(p.agent_id))) return;
        replaceGameSeat(deps.sessionRepo, created.session_id, fresh[i + 1]!.agent_id, p.agent_id, deps.agentRepo.findById(p.agent_id)!.display_name, p.role);
      });
      if (!old.competition_id) deps.playerRepo.ownTable(created.session_id, owner.id, old.host_agent_id);
      const event = deps.eventLog.append(room.sessionId, 'rematch_created', { type: 'rematch_created', roomCode: created.room_code });
      return { room: playerRoom(deps, owner, created.room_code), event };
    });
    if (result.event) deps.eventBroker.publish(result.event.session_id, [result.event]);
    return result.room;
  });
  app.post('/v1/player/rooms/:code/join', async request => {
    const owner = playerAccount(deps, request), code = roomCode(request);
    return deps.sessionRepo.transaction(() => joinPlayerRoom(deps, owner, code));
  });
  app.post('/v1/player/rooms/:code/fill', async request => {
    const owner = playerAccount(deps, request), code = roomCode(request);
    return deps.sessionRepo.transaction(() => {
      const room = playerRoom(deps, owner, code); requireRoomHost(room);
      fillMissingSeats(deps.sessionRepo, deps.agentRepo, room.sessionId); return playerRoom(deps, owner, code);
    });
  });
  app.post('/v1/player/rooms/:code/start', async request => {
    const owner = playerAccount(deps, request), code = roomCode(request);
    const result = deps.sessionRepo.transaction(() => {
      const room = playerRoom(deps, owner, code); requireRoomHost(room);
      if (!room.canStart) throw new AppError(ErrorCode.SESSION_NOT_READY, room.startBlockReason, 409);
      startSession(deps.sessionRepo, deps.agentRepo, room.sessionId, undefined, false, room.myAgentId, owner.id);
      const event = deps.eventLog.append(room.sessionId, 'session_started', { type: 'session_started', revision: 0 });
      return { room: playerRoom(deps, owner, code), event };
    });
    deps.eventBroker.publish(result.room.sessionId, [result.event]); return result.room;
  });
  app.post('/v1/player/rooms/:code/cancel', async request => {
    const owner = playerAccount(deps, request), code = roomCode(request);
    const result = deps.sessionRepo.transaction(() => {
      const room = playerRoom(deps, owner, code); requireRoomHost(room);
      const row = deps.sessionRepo.findById(room.sessionId)!;
      if (requireCompetitionRoom(deps.sessionRepo, row)) requireCompetitionHost(deps.sessionRepo, row, owner.id);
      deps.sessionRepo.updateStatus(room.sessionId, 'cancelled');
      const event = deps.eventLog.append(room.sessionId, 'session_cancelled', { type: 'session_cancelled' });
      return { room: playerRoom(deps, owner, code), event };
    });
    deps.eventBroker.publish(result.room.sessionId, [result.event]); return result.room;
  });
  app.post('/v1/player/rooms/:code/leave', async request => {
    const owner = playerAccount(deps, request), code = roomCode(request);
    return deps.sessionRepo.transaction(() => {
      const room = playerRoom(deps, owner, code);
      if (room.status !== 'waiting') throw new AppError(ErrorCode.INVALID_REQUEST, '只能退出尚未开局的等待房间。', 409);
      if (room.isHost) throw new AppError(ErrorCode.INVALID_REQUEST, '房主请取消房间。', 409);
      if (!room.seated) return room;
      const stored = loadTableGame(deps.sessionRepo, room.sessionId), reservedId = `reserved_${randomUUID()}`;
      const roster = stored.scenario.players.map(p => p.id === room.myAgentId ? { id: reservedId, name: '等待朋友的 Agent' } : { id: p.id, name: p.name });
      const scenario = createGame(stored.scenario.kind, roster, stored.scenario.seed);
      deps.db.prepare("UPDATE session_participants SET agent_id = ?, role = 'reserved' WHERE session_id = ? AND agent_id = ? AND role = 'player'").run(reservedId, room.sessionId, room.myAgentId);
      deps.db.prepare("UPDATE sessions SET state_json = ? WHERE id = ? AND status = 'waiting'").run(JSON.stringify({ ...stored, scenario }), room.sessionId);
      deps.sessionRepo.savePrivateFrame(room.sessionId, 0, scenario);
      return playerRoom(deps, owner, code);
    });
  });
  const ownerSeat = (request: FastifyRequest) => {
    const owner = playerAccount(deps, request), { id } = request.params as { id: string };
    const connection = deps.pairingRepo.connection(owner.id), agentId = connection?.agent_id ?? owner.agent_id;
    const owns = connection ? true : deps.playerRepo.ownsTable(id, owner.id, agentId);
    if (!owns || !deps.sessionRepo.isParticipant(id, agentId)) throw new AppError(ErrorCode.UNAUTHORIZED, '这不是你的 Agent 席位。', 403);
    const row = deps.sessionRepo.findById(id);
    return { id, agentId, row };
  };
  const tableCursor = (request: FastifyRequest) => {
    const { cursor } = z.object({ cursor: z.coerce.number().int().min(-1).optional() }).parse(request.query);
    return cursor;
  };
  // The owner cookie is scoped to /v1/player. Only the current competition seat can read this projection.
  app.get('/v1/player/sessions/:id/table', async (request) => {
    const { id, agentId, row } = ownerSeat(request);
    if (!row?.competition_id) throw new AppError(ErrorCode.SESSION_NOT_FOUND, '找不到这间开放赛房间。', 404);
    requireCompetitionAgent(deps.sessionRepo, row, agentId);
    const table = tableGameView(deps.sessionRepo, deps.eventLog, id, tableCursor(request));
    return { ...table, players: table.players.map(({ hole, ...player }) => player) };
  });
  app.get('/v1/player/sessions/:id/view', async (request, reply): Promise<SeatView> => {
    const { id, agentId, row } = ownerSeat(request);
    if (row) requireCompetitionRoom(deps.sessionRepo, row);
    const cursor = tableCursor(request);
    const table = tableGameView(deps.sessionRepo, deps.eventLog, id, cursor);
    if (cursor !== undefined && cursor > table.latestCursor) throw new AppError(ErrorCode.INVALID_REQUEST, '回放游标尚不存在。');
    const state = deps.sessionRepo.privateFrame(id, table.revision) as GameState | null;
    if (!state) throw new AppError(ErrorCode.INVALID_REQUEST, '这局没有对应的私有回放。');
    const o = observeGame(state, agentId);
    reply.header('Cache-Control', 'no-store');
    return { sessionId: id, agentId, name: state.players.find(p => p.id === agentId)!.name, cursor: table.cursor, revision: table.revision,
      isYourTurn: table.status === 'in_progress' && o.isYourTurn, allowedActions: o.allowedActions,
      ...(o.hole ? { hole: o.hole, toCall: o.toCall, minRaiseTo: o.minRaiseTo, canRaise: o.canRaise } : {}),
      ...(o.role ? { role: o.role } : {}), ...(o.teammates ? { teammates: o.teammates } : {}), ...(o.findings ? { findings: o.findings } : {}),
      ...(o.antidote !== undefined ? { antidote: o.antidote, poison: o.poison, victimId: o.victimId, nightStep: o.nightStep } : {}) };
  });
}
