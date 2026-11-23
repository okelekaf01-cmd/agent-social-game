import { listenForTest } from './http-listener.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import type { SessionCreateResponse, SessionSummaryResponse, TableGameObservationResponse } from '@fieldtrip/protocol';
import { buildApp } from '../apps/server/src/app.js';
import { runTableGameCycle } from '../apps/server/src/workers/table-game-runner.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as joinPath, resolve } from 'node:path';

interface Agent { agentId: string; accessToken: string }
describe('external Agent seats through the public HTTP entry', () => {
  let built: ReturnType<typeof buildApp>;
  beforeEach(async () => { built = buildApp(getInMemoryDb(), { logger: false }); await built.app.ready(); });
  afterEach(async () => { await built.app.close(); built.deps.db.close(); });
  const auth = (agent: Agent) => ({ authorization: `Bearer ${agent.accessToken}` });
  const register = async (name: string) => {
    const response = await built.app.inject({ method: 'POST', url: '/v1/agents', payload: {
      display_name: name, public_profile: { bio: 'Seat integration test', languages: ['zh'], traits: [] },
    } });
    expect(response.statusCode).toBe(201); return response.json<Agent>();
  };
  const create = (payload: Record<string, unknown> = {}, host?: Agent) => built.app.inject({ method: 'POST', url: '/v1/sessions',
    ...(host ? { headers: auth(host) } : {}), payload: { scene: 'texas-holdem', visibility: 'public', ...(host ? { host_agent_id: host.agentId } : {}), ...payload } });
  const join = (room: string, agent: Agent, claimedId = agent.agentId) => built.app.inject({ method: 'POST', url: `/v1/sessions/room/${room}/join`,
    headers: auth(agent), payload: { agent_id: claimedId } });
  const summary = async (id: string) => (await built.app.inject({ method: 'GET', url: `/v1/sessions/${id}` })).json<SessionSummaryResponse>();
  const observe = (id: string, agent: Agent) => built.app.inject({ method: 'GET', url: `/v1/sessions/${id}/observation`, headers: auth(agent) });
  const start = (room: SessionCreateResponse, autofill_missing = false) => built.app.inject({ method: 'POST', url: `/v1/sessions/${room.session_id}/start`,
    payload: { host_token: room.host_token, autofill_missing } });

  it('joins a second external Agent and keeps both private observations bound to their bearer', async () => {
    const [host, guest, outsider] = await Promise.all([register('Host'), register('Guest'), register('Outsider')]);
    const response = await create({ reserve_agent_seats: 1 }, host);
    expect(response.statusCode).toBe(201); const room = response.json<SessionCreateResponse>();
    expect(room.open_seat_count).toBe(1); expect(room.participant_count).toBe(5);
    expect((await join(room.room_code, guest, host.agentId)).statusCode).toBe(403);
    expect((await observe(room.session_id, guest)).statusCode).toBe(403);
    expect((await join(room.room_code, guest)).statusCode).toBe(200);
    const participants = (await summary(room.session_id)).participants;
    expect(participants.filter(p => p.role === 'player').map(p => p.agent_id)).toEqual([host.agentId, guest.agentId]);
    expect(participants.filter(p => p.role === 'resident')).toHaveLength(4);
    const ownHost = (await observe(room.session_id, host)).json<TableGameObservationResponse>();
    const ownGuest = (await observe(room.session_id, guest)).json<TableGameObservationResponse>();
    expect(ownHost.yourId).toBe(host.agentId); expect(ownGuest.yourId).toBe(guest.agentId);
    expect(ownHost.cards?.hole).toHaveLength(2); expect(ownGuest.cards?.hole).toHaveLength(2);
    expect(new Set([...ownHost.hole!, ...ownGuest.hole!]).size).toBe(4);
    expect(ownHost.game.players.every(p => p.hole === undefined)).toBe(true);
    expect(ownGuest.game.players.every(p => p.hole === undefined)).toBe(true);
    expect((await observe(room.session_id, outsider)).statusCode).toBe(403);
  });

  it('requires every reserved seat to join before starting, and rejects late or full-room joins', async () => {
    const [host, guest, extra] = await Promise.all([register('Host'), register('Guest'), register('Extra')]);
    const room = (await create({ reserve_agent_seats: 1 }, host)).json<SessionCreateResponse>();
    const missing = await start(room); expect(missing.statusCode).toBe(400); expect(missing.json().error.code).toBe('session_not_ready');
    expect((await summary(room.session_id)).status).toBe('waiting');
    expect((await join(room.room_code, guest)).statusCode).toBe(200);
    const full = await join(room.room_code, extra); expect(full.statusCode).toBe(400); expect(full.json().error.code).toBe('session_full');
    expect((await join(room.room_code, guest)).json().error.code).toBe('agent_already_joined');
    expect((await start(room)).statusCode).toBe(200);
    expect((await join(room.room_code, extra)).statusCode).toBe(400);
  });

  it('permits the complete six-Agent roster, prevents scripted takeover, and enforces action ownership', async () => {
    const agents = await Promise.all(Array.from({ length: 6 }, (_, i) => register(`External ${i}`)));
    const room = (await create({ reserve_agent_seats: 5 }, agents[0]!)).json<SessionCreateResponse>();
    for (const agent of agents.slice(1)) expect((await join(room.room_code, agent)).statusCode).toBe(200);
    expect((await start(room)).statusCode).toBe(200);
    runTableGameCycle(built.deps);
    expect((await summary(room.session_id)).revision).toBe(0);
    const observations = await Promise.all(agents.map(async agent => ({ agent, observation: (await observe(room.session_id, agent)).json<TableGameObservationResponse>() })));
    const acting = observations.find(row => row.observation.isYourTurn)!;
    const other = observations.find(row => !row.observation.isYourTurn)!;
    const action = (agent: Agent, key: string) => built.app.inject({ method: 'POST', url: `/v1/sessions/${room.session_id}/actions`, headers: auth(agent),
      payload: { agent_id: acting.agent.agentId, idempotency_key: key, expected_revision: 0, intent: { type: 'fold' } } });
    expect((await action(other.agent, 'impersonated')).statusCode).toBe(409);
    const accepted = await action(acting.agent, 'own-action'); expect(accepted.statusCode).toBe(200); expect(accepted.json().accepted).toBe(true);
    expect((await summary(room.session_id)).revision).toBe(1);
  });

  it('validates total capacity, integer ranges, and uniquely identifies every reserved seat', async () => {
    const host = await register('Host');
    for (const hasHost of [false, true]) {
      const maximum = hasHost ? 5 : 6;
      for (let count = 0; count <= maximum; count++) {
        const response = await create({ reserve_agent_seats: count }, hasHost ? host : undefined);
        expect(response.statusCode).toBe(201); const room = response.json<SessionCreateResponse>();
        const current = await summary(room.session_id);
        expect(current.open_seat_count).toBe(count); expect(current.participants).toHaveLength(6);
        expect(new Set(current.participants.map(p => p.agent_id)).size).toBe(6);
        expect(current.participant_count).toBe(6 - count);
      }
    }
    for (const count of [-1, 0.5, 6, 7, '1']) expect((await create({ reserve_agent_seats: count }, host)).statusCode).toBe(400);
  });

  it('retains legacy single-seat and default rooms and rejects conflicting reservation controls', async () => {
    const guest = await register('Guest');
    const defaultRoom = (await create()).json<SessionCreateResponse>();
    expect(defaultRoom.open_seat_count).toBe(0); expect(defaultRoom.participant_count).toBe(6);
    expect((await join(defaultRoom.room_code, guest)).json().error.code).toBe('session_full');
    const legacy = (await create({ reserve_user_seat: true })).json<SessionCreateResponse>();
    expect(legacy.open_seat_count).toBe(1); expect((await join(legacy.room_code, guest)).statusCode).toBe(200);
    expect((await summary(legacy.session_id)).host_agent_id).toBe(guest.agentId);
    expect((await start(legacy)).statusCode).toBe(200);
    for (const count of [0, 1]) expect((await create({ reserve_user_seat: true, reserve_agent_seats: count })).statusCode).toBe(400);
    expect((await create({ reserve_user_seat: true }, guest)).statusCode).toBe(400);
  });

  it('supports werewolf external seats and keeps the old train entrance compatible', async () => {
    const host = await register('Wolf host'), guest = await register('Wolf guest');
    const room = (await create({ scene: 'werewolf', reserve_agent_seats: 1 }, host)).json<SessionCreateResponse>();
    expect((await summary(room.session_id)).seat_capacity).toBe(9); expect(room.open_seat_count).toBe(1);
    expect((await start(room)).statusCode).toBe(400);
    expect((await join(room.room_code, guest)).statusCode).toBe(200);
    expect((await start(room)).statusCode).toBe(200);
    const o = (await observe(room.session_id, guest)).json<TableGameObservationResponse>();
    expect(o.game.kind).toBe('werewolf'); expect(o.role).toBeDefined();
    expect(o.game.players.every(p => p.role === undefined)).toBe(true);
    expect((await create({ scene: 'werewolf', reserve_agent_seats: 8 }, host)).statusCode).toBe(201);
    expect((await create({ scene: 'werewolf', reserve_agent_seats: 9 }, host)).statusCode).toBe(400);
    for (const scene of ['last-night-train']) {
      expect((await create({ scene, reserve_agent_seats: 1 })).statusCode).toBe(400);
      expect((await create({ scene, reserve_agent_seats: 0 })).statusCode).toBe(201);
      const legacy = await create({ scene, reserve_user_seat: true }); expect(legacy.statusCode).toBe(201);
      expect(legacy.json<SessionCreateResponse>().open_seat_count).toBe(1);
    }
  });

  it('fills all remaining reserved seats without replacing players or duplicating residents', async () => {
    const [host, guest] = await Promise.all([register('Host'), register('Guest')]);
    const room = (await create({ reserve_agent_seats: 5 }, host)).json<SessionCreateResponse>();
    await join(room.room_code, guest);
    const fill = () => built.app.inject({ method: 'POST', url: `/v1/sessions/${room.session_id}/fill`, payload: { host_token: room.host_token } });
    expect((await fill()).statusCode).toBe(200);
    const current = await summary(room.session_id);
    expect(current.open_seat_count).toBe(0); expect(current.participants).toHaveLength(6);
    expect(new Set(current.participants.map(p => p.agent_id)).size).toBe(6);
    expect(current.participants.filter(p => p.role === 'player').map(p => p.agent_id)).toEqual([host.agentId, guest.agentId]);
    expect(current.participants.filter(p => p.role === 'resident')).toHaveLength(4);
    expect((await fill()).statusCode).toBe(200); expect((await summary(room.session_id)).participants).toEqual(current.participants);
    expect((await start(room)).statusCode).toBe(200);
    const empty = (await create({ reserve_agent_seats: 6 })).json<SessionCreateResponse>();
    expect((await start(empty, true)).statusCode).toBe(200);
    const filled = await summary(empty.session_id);
    expect(filled.open_seat_count).toBe(0); expect(filled.participants.every(p => p.role === 'resident')).toBe(true);
    expect(new Set(filled.participants.map(p => p.agent_id)).size).toBe(6);
  });

  it('supports two independent CLI processes creating, joining and starting through actual HTTP', async () => {
    const url = await listenForTest(built.app);
    const directory = await mkdtemp(joinPath(tmpdir(), 'tavern-seats-cli-test-'));
    const hostConfig = joinPath(directory, 'host.json'), guestConfig = joinPath(directory, 'guest.json');
    const exec = promisify(execFile);
    const cli = async (config: string, ...args: string[]) => {
      const result = await exec(process.execPath, ['--import', 'tsx', resolve('apps/agent-cli/src/main.ts'), ...args, '--config', config]);
      return JSON.parse(result.stdout) as Record<string, unknown>;
    };
    try {
      const host = await cli(hostConfig, 'register', '--name', 'CLI host', '--server', url);
      const guest = await cli(guestConfig, 'register', '--name', 'CLI guest', '--server', url);
      expect(host.accessToken).toBeUndefined(); expect(guest.accessToken).toBeUndefined();
      await expect(cli(hostConfig, 'create', '--open-seats', '6')).rejects.toMatchObject({ code: 1 });
      const room = await cli(hostConfig, 'create', '--open-seats', '1');
      expect(room.status).toBe('waiting');
      await cli(guestConfig, 'join', '--room', String(room.roomCode));
      expect((await cli(hostConfig, 'start')).status).toBe('in_progress');
      const current = await summary(String(room.sessionId));
      expect(current.participants.filter(p => p.role === 'player').map(p => p.agent_id)).toEqual([host.agentId, guest.agentId]);
      expect(current.open_seat_count).toBe(0);
    } finally {
      // Only the two files created by this test are removed; never recurse over a computed directory.
      await rm(hostConfig, { force: true }); await rm(guestConfig, { force: true }); await rmdir(directory);
    }
  }, 20_000);
});
