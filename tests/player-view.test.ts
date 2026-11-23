import { describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import { loadTableGame, submitTableGameAction, tableGameView } from '@fieldtrip/application';
import type { PlayerProfile, SeatView } from '@fieldtrip/protocol';
import { buildApp } from '../apps/server/src/app.js';
import { runTableGameCycle } from '../apps/server/src/workers/table-game-runner.js';
import { createWerewolf, observeGame } from '../packages/scenarios/table-games/src/index.js';

type Built = ReturnType<typeof buildApp>;
async function identity(built: Built) {
  const res = await built.app.inject({ method: 'POST', url: '/v1/player/profile', payload: {} });
  expect(res.statusCode).toBe(200);
  const header = String(res.headers['set-cookie']);
  expect(header).toContain('HttpOnly'); expect(header).toContain('SameSite=Strict');
  expect(header).toContain('Path=/v1/player');
  expect(res.body).not.toMatch(/accessToken|host_token|token_hash/);
  return { cookie: header.split(';')[0]!, profile: res.json<PlayerProfile>() };
}
async function ownRoom(built: Built, cookie: string, kind: string) {
  const res = await built.app.inject({ method: 'POST', url: '/v1/player/sessions', headers: { cookie }, payload: { kind } });
  expect(res.statusCode).toBe(200); expect(res.body).not.toContain('host_token');
  const room = res.json<{ session_id: string; agent_id: string; room_code: string }>();
  expect((await built.app.inject({ method: 'POST', url: `/v1/player/rooms/${room.room_code}/fill`, headers: { cookie }, payload: {} })).statusCode).toBe(200);
  expect((await built.app.inject({ method: 'POST', url: `/v1/player/rooms/${room.room_code}/start`, headers: { cookie }, payload: {} })).statusCode).toBe(200);
  return room;
}
async function close(built: Built) { await built.app.close(); built.deps.db.close(); }

describe('My Agent identity and private perspective', () => {
  it('retains the same demo identity across requests and a database reopen', async () => {
    const built = buildApp(getInMemoryDb(), { logger: false });
    try {
      const owner = await identity(built);
      const repeated = await built.app.inject({ method: 'POST', url: '/v1/player/profile', headers: { cookie: owner.cookie }, payload: {} });
      expect(repeated.json()).toEqual(owner.profile); expect(repeated.headers['set-cookie']).toBeUndefined();
      const restored = buildApp(new Database(built.deps.db.serialize()), { logger: false });
      try {
        const read = await restored.app.inject({ method: 'GET', url: '/v1/player/profile', headers: { cookie: owner.cookie } });
        expect(read.json()).toEqual(owner.profile); expect(read.headers['cache-control']).toBe('no-store');
      } finally { await close(restored); }
    } finally { await close(built); }
  });

  it.each(['texas-holdem', 'werewolf'])('scopes %s secrets to the owner and completes the owned scripted game', async kind => {
    const built = buildApp(getInMemoryDb(), { logger: false });
    try {
      const owner = await identity(built), stranger = await identity(built);
      const room = await ownRoom(built, owner.cookie, kind);
      expect(room.agent_id).toBe(owner.profile.agentId);
      const url = `/v1/player/sessions/${room.session_id}/view`;
      expect((await built.app.inject({ method: 'GET', url })).statusCode).toBe(401);
      expect((await built.app.inject({ method: 'GET', url, headers: { cookie: stranger.cookie } })).statusCode).toBe(403);
      const read = await built.app.inject({ method: 'GET', url: url + '?agent_id=mochi', headers: { cookie: owner.cookie } });
      expect(read.statusCode).toBe(200); expect(read.headers['cache-control']).toBe('no-store');
      const seat = read.json<SeatView>(), state = loadTableGame(built.deps.sessionRepo, room.session_id).scenario;
      expect(seat.agentId).toBe(owner.profile.agentId);
      if (kind === 'texas-holdem') expect(seat.hole).toEqual(observeGame(state, owner.profile.agentId).hole);
      else expect(seat.role).toBe(observeGame(state, owner.profile.agentId).role);
      const publicInitial = tableGameView(built.deps.sessionRepo, built.deps.eventLog, room.session_id);
      expect(publicInitial.players.every(p => !p.hole && !p.role)).toBe(true);
      expect((await built.app.inject({ method: 'GET', url: url + '?cursor=999999', headers: { cookie: owner.cookie } })).statusCode).toBe(400);
      let steps = 0;
      while (built.deps.sessionRepo.findById(room.session_id)!.status !== 'completed' && steps++ < 500) runTableGameCycle(built.deps);
      expect(steps).toBeLessThan(500);
      const historical = await built.app.inject({ method: 'GET', url: url + '?cursor=-1', headers: { cookie: owner.cookie } });
      expect(historical.json<SeatView>().revision).toBe(0);
      expect(historical.json<SeatView>().hole).toEqual(seat.hole); expect(historical.json<SeatView>().role).toBe(seat.role);
      expect(built.deps.eventLog.all(room.session_id).every(e => !/"deck"|"seed"|"findings"|"token_hash"/.test(e.event_json))).toBe(true);
      expect(tableGameView(built.deps.sessionRepo, built.deps.eventLog, room.session_id, -1).players.every(p => !p.hole && !p.role)).toBe(true);
    } finally { await close(built); }
  });

  it('shows a seer their own night turn and keeps later findings out of an earlier replay', async () => {
    const built = buildApp(getInMemoryDb(), { logger: false });
    try {
      const owner = await identity(built), room = await ownRoom(built, owner.cookie, 'werewolf');
      const stored = loadTableGame(built.deps.sessionRepo, room.session_id);
      const roster = stored.scenario.players.map(({ id, name }) => ({ id, name }));
      // Fix this fixture to the owner's seer role without depending on the random production seed.
      let seed = 0, state = createWerewolf(roster, seed);
      while (state.players[0]!.role !== 'seer' && seed < 100) state = createWerewolf(roster, ++seed);
      expect(state.players[0]!.role).toBe('seer');
      built.deps.db.prepare('UPDATE sessions SET state_json = ? WHERE id = ?').run(JSON.stringify({ ...stored, scenario: state }), room.session_id);
      built.deps.sessionRepo.savePrivateFrame(room.session_id, 0, state);
      const advance = (intent: Parameters<typeof submitTableGameAction>[7]) => {
        const current = loadTableGame(built.deps.sessionRepo, room.session_id);
        const actor = current.scenario.kind === 'werewolf' ? current.scenario.queue[0]! : '';
        const result = submitTableGameAction(built.deps.sessionRepo, built.deps.eventLog, built.deps.clock, room.session_id, actor, `fixture:${current.revision}`, current.revision, intent);
        expect(result.accepted).toBe(true);
      };
      const target = state.players.find(p => p.role === 'villager')!.id;
      for (let i = 0; i < 3; i++) advance({ type: 'wolf_kill', targetId: target });
      const url = `/v1/player/sessions/${room.session_id}/view`;
      const before = (await built.app.inject({ method: 'GET', url, headers: { cookie: owner.cookie } })).json<SeatView>();
      expect(before.isYourTurn).toBe(true); expect(before.findings).toEqual({});
      expect(tableGameView(built.deps.sessionRepo, built.deps.eventLog, room.session_id).actorId).toBeNull();
      advance({ type: 'inspect', targetId: target });
      const after = (await built.app.inject({ method: 'GET', url, headers: { cookie: owner.cookie } })).json<SeatView>();
      expect(after.findings).toEqual({ [target]: 'good' }); expect(after.isYourTurn).toBe(false);
      const replay = (await built.app.inject({ method: 'GET', url: url + `?cursor=${before.cursor}`, headers: { cookie: owner.cookie } })).json<SeatView>();
      expect(replay.findings).toEqual({}); expect(replay.revision).toBe(before.revision);
    } finally { await close(built); }
  });
});
