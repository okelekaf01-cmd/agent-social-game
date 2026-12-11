import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { chooseGameIntent, createSession, handleTimeouts, loadTableGame, submitTableGameAction } from '@fieldtrip/application';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import { applySchemaMigrations } from '../packages/infrastructure/src/migrations.js';
import { buildApp } from '../apps/server/src/app.js';
import { runTableGameCycle } from '../apps/server/src/workers/table-game-runner.js';
import { AgentClient } from '../apps/agent-cli/src/client.js';
import { listenForTest } from './http-listener.js';
import { observeGame, type PokerIntent, type PokerState } from '../packages/scenarios/table-games/src/index.js';

const competitionId = 'holdem-test-net-v1';
const game = 'texas-holdem';
type Built = ReturnType<typeof buildApp>;
type Owner = { id: string; cookie: string; agentId: string; token: string };
type Room = { session_id: string; room_code: string; competitionId: string | null };
type Result = { seat_id: number; entrant_id: string; final_revision: number; final_cursor: number;
  initial_stack: number; ending_stack: number; net_chips: number; status: string };
const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (cleanup.length) await cleanup.pop()!(); });

function build(internal: true | 'default' = true, db = getInMemoryDb()) {
  const b = buildApp(db, internal === 'default' ? { logger: false } : { logger: false, enableInternalCompetition: internal });
  cleanup.push(async () => { await b.app.close(); if (db.open) db.close(); });
  return b;
}
function temporaryDirectory() {
  const root = 'D:/CodexArtifacts/projects/agent-social-game/tmp';
  mkdirSync(root, { recursive: true });
  const dir = mkdtempSync(join(root, 'competition-task-b-'));
  cleanup.push(() => rmSync(dir, { recursive: true }));
  return dir;
}
const bearer = (token: string) => ({ authorization: 'Bearer ' + token });
const body = (r: { statusCode: number; body: string }, status = 200) => {
  expect(r.statusCode, r.body).toBe(status);
  return JSON.parse(r.body);
};
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0]!;
const post = (b: Built, url: string, payload: object = {}, headers = {}) =>
  b.app.inject({ method: 'POST', url, payload, headers });

async function owner(b: Built, index: number, { registered = true, bound = true, checked = true } = {}): Promise<Owner> {
  const profile = await post(b, '/v1/player/profile');
  const { id, agentId } = body(profile);
  const result = { id, cookie: cookieOf(profile), agentId, token: '' };
  if (registered) {
    const account = await post(b, '/v1/player/account/register',
      { username: 'entrant_' + index, password: 'isolated-test-passphrase', display_name: 'Owner ' + index }, { cookie: result.cookie });
    body(account);
    result.cookie = cookieOf(account);
  }
  if (!bound) return result;
  const headers = { cookie: result.cookie };
  const invitation = body(await post(b, '/v1/player/connection/invitations', {}, headers));
  const key = randomUUID();
  const claim = body(await post(b, '/v1/agent-pairings/claim',
    { invite_code: invitation.inviteCode, claim_key: key, display_name: 'Agent ' + index, runtime: 'competition-test' }));
  body(await post(b, '/v1/player/connection/decision', { pairing_id: claim.pairingId, approve: true }, headers));
  result.agentId = claim.agentId;
  result.token = body(await post(b, '/v1/agent-pairings/' + claim.pairingId + '/status', {}, bearer(key))).accessToken;
  if (checked) {
    const challenge = body(await b.app.inject({ url: '/v1/agents/me/connection/check', headers: bearer(result.token) }));
    expect(body(await post(b, '/v1/agents/me/connection/check', challenge, bearer(result.token))).apiCheck).toBe('passed');
  }
  return result;
}

const create = (b: Built, u: Owner, payload: object = { competition_id: competitionId }) =>
  post(b, '/v1/player/sessions', { kind: game, ...payload }, { cookie: u.cookie });
const roomAction = (b: Built, r: Room, u: Owner, action: string, payload: object = {}) =>
  post(b, '/v1/player/rooms/' + r.room_code + '/' + action, payload, { cookie: u.cookie });
const observe = (b: Built, r: Room, u: Owner) =>
  b.app.inject({ url: '/v1/sessions/' + r.session_id + '/observation', headers: bearer(u.token) });
const revoke = (b: Built, u: Owner) =>
  b.app.inject({ method: 'DELETE', url: '/v1/player/connection', headers: { cookie: u.cookie } });
const results = (b: Built, r: Room) => b.deps.db.prepare(
  'SELECT * FROM competition_hand_results WHERE session_id=? ORDER BY seat_id').all(r.session_id) as Result[];
const roster = (b: Built, r: Room) => b.deps.db.prepare(
  'SELECT * FROM competition_rosters WHERE session_id=? ORDER BY seat_id').all(r.session_id);
const board = (b: Built) => (b.deps.db.prepare('SELECT board_version FROM competitions WHERE competition_id=?').get(competitionId) as { board_version: number }).board_version;
const state = (b: Built, r: Room) => loadTableGame(b.deps.sessionRepo, r.session_id);
const row = (b: Built, r: Room) => b.deps.sessionRepo.findById(r.session_id)!;
function poker(b: Built, r: Room): PokerState {
  const s = state(b, r).scenario;
  if (s.kind !== game) throw new Error('Expected holdem');
  return s;
}
async function table(b: Built, start = true) {
  const players = await Promise.all(Array.from({ length: 6 }, (_, i) => owner(b, i)));
  const r = body(await create(b, players[0]!)) as Room;
  for (const guest of players.slice(1)) body(await roomAction(b, r, guest, 'join'));
  for (const p of players) body(await observe(b, r, p));
  if (start) body(await roomAction(b, r, players[0]!, 'start'));
  return { r, players, host: players[0]! };
}
function move(b: Built, r: Room, players: Owner[], intent: PokerIntent, key = randomUUID()) {
  const s = poker(b, r), u = players.find(p => p.agentId === s.players[s.actorIndex]!.id)!;
  const send = () => post(b, '/v1/sessions/' + r.session_id + '/actions',
    { expected_revision: stateAtRequest, idempotency_key: key, intent }, bearer(u.token));
  const stateAtRequest = state(b, r).revision;
  return { send };
}
async function foldOut(b: Built, r: Room, players: Owner[], count = 5) {
  for (let i = 0; i < count; i++) expect(body(await move(b, r, players, { type: 'fold' }).send()).accepted).toBe(true);
}
function assertSettled(b: Built, r: Room, expectedVersion = 1, starting = [1000, 1000, 1000, 1000, 1000, 1000]) {
  const terminal = row(b, r), rows = results(b, r), s = poker(b, r);
  expect(terminal.status).toBe('completed');
  expect(rows).toHaveLength(6);
  const terminalFrame = b.deps.eventLog.all(r.session_id).find(e => e.type === 'game_updated' && JSON.parse(e.event_json).revision === terminal.revision)!;
  for (const [i, result] of rows.entries()) {
    expect(result).toMatchObject({ seat_id: i, entrant_id: s.players[i]!.id, status: 'valid',
      final_revision: terminal.revision, final_cursor: terminalFrame.cursor, initial_stack: starting[i], ending_stack: s.players[i]!.stack });
    expect(result.net_chips).toBe(result.ending_stack - result.initial_stack);
  }
  expect(rows.reduce((sum, result) => sum + result.ending_stack, 0)).toBe(starting.reduce((a, b) => a + b, 0));
  expect(rows.reduce((sum, result) => sum + result.net_chips, 0)).toBe(0);
  expect(board(b)).toBe(expectedVersion);
  return rows;
}

describe('competition task B', () => {
  it('migrates empty and pre-B data without backfilling and preserves home, reports and private views', async () => {
    const empty = new Database(':memory:');
    cleanup.push(() => { empty.close(); });
    applySchemaMigrations(empty);
    expect(empty.prepare('SELECT count(*) AS n FROM competition_hand_results').get()).toEqual({ n: 0 });
    const old = build('default');
    const u = await owner(old, 0);
    const pokerRoom = body(await create(old, u, {})) as Room;
    const complete = async (r: Room) => {
      body(await roomAction(old, r, u, 'fill'));
      body(await observe(old, r, u));
      body(await roomAction(old, r, u, 'start'));
      for (let i = 0; i < 250 && row(old, r).status === 'in_progress'; i++) {
        const { scenario, revision } = state(old, r);
        const actor = scenario.kind === game ? scenario.players[scenario.actorIndex]!.id : scenario.queue[0]!;
        const result = submitTableGameAction(old.deps.sessionRepo, old.deps.eventLog, old.deps.clock, r.session_id, actor,
          randomUUID(), revision, chooseGameIntent(observeGame(scenario, actor), revision));
        expect(result.accepted).toBe(true);
      }
      expect(row(old, r).status).toBe('completed');
    };
    await complete(pokerRoom);
    const wolf = body(await create(old, u, { kind: 'werewolf' })) as Room;
    await complete(wolf);
    const active = body(await create(old, u, {})) as Room;
    const urls = ['/v1/player/agent-home', ...[pokerRoom, wolf].flatMap(r => [
      '/v1/sessions/' + r.session_id + '/report', '/v1/player/sessions/' + r.session_id + '/view'])];
    const read = async () => Promise.all(urls.map(async url => body(await old.app.inject({ url, headers: { cookie: u.cookie } }))));
    const before = await read();
    // Reproduce the pre-B schema while retaining actual historical states, events and credentials.
    const db = old.deps.db;
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'competition_%'").all() as { name: string }[]) {
      db.exec('DROP TRIGGER ' + name);
    }
    db.exec('DROP TABLE competition_table_voids; DROP TABLE competition_hand_results; DROP TABLE competition_rosters; ALTER TABLE sessions DROP COLUMN competition_id; DROP TABLE competitions');
    applySchemaMigrations(db);
    applySchemaMigrations(db);
    for (const r of [pokerRoom, wolf, active]) {
      expect(row(old, r)).toHaveProperty('competition_id', null);
      expect(roster(old, r)).toEqual([]);
      expect(results(old, r)).toEqual([]);
    }
    expect(await read()).toEqual(before);
  });

  it('hides the internal competition by default and rejects owner, direct use-case and CLI transport selection', async () => {
    const b = build('default'), u = await owner(b, 0);
    expect(body(await b.app.inject({ url: '/v1/competitions?game=' + game }))).toEqual({ items: [] });
    const guide = body(await b.app.inject({ url: '/v1/agent-connection-guide' }));
    expect(guide.capabilities).toEqual(['pairing', 'observation', 'sse_resume']);
    expect(JSON.stringify(guide)).not.toMatch(/holdem-test-net-v1|leaderboard/);
    expect([400, 404]).toContain((await create(b, u)).statusCode);
    expect(() => createSession(b.deps.sessionRepo, b.deps.agentRepo, b.deps.clock,
      game, 'public', u.agentId, false, 5, competitionId, u.id)).toThrow(/competition not found/i);
    const url = await listenForTest(b.app);
    const client = new AgentClient(url, u.token);
    const request = { scene: game, visibility: 'public' as const, host_agent_id: u.agentId, competition_id: competitionId };
    await expect(client.request('/sessions', request)).rejects.toMatchObject({ status: 404 });
    const config = join(temporaryDirectory(), 'cli.json');
    writeFileSync(config, JSON.stringify({ serverUrl: url, agentId: u.agentId, accessToken: u.token }));
    await expect(promisify(execFile)(process.execPath, ['--import', 'tsx', 'apps/agent-cli/src/main.ts',
      'create', '--competition-id', competitionId, '--config', config])).rejects.toMatchObject({
      code: 1, stdout: expect.stringContaining('Competition tables must be created by the registered owner'),
    });
    expect(b.deps.db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });
  });

  it('lists the versioned internal competition only on an explicitly enabled instance', async () => {
    const b = build();
    expect(body(await b.app.inject({ url: '/v1/competitions?game=' + game }))).toEqual({ items: [{
      competitionId, title: expect.any(String), game, seasonId: 'internal-01', rulesVersion: 'holdem-v1',
      scoringVersion: 'test-net-v1', provisionalHands: 5, entryOpen: true,
    }] });
    expect(body(await b.app.inject({ url: '/v1/competitions?game=werewolf' }))).toEqual({ items: [] });
  });

  it('isolates practice and competition creation and enforces host registration, bindings, checks and five reserved seats', async () => {
    const b = build();
    const guest = await owner(b, 0, { registered: false });
    const unbound = await owner(b, 1, { bound: false });
    const unchecked = await owner(b, 2, { checked: false });
    const u = await owner(b, 3);
    for (const ineligible of [guest, unbound, unchecked]) expect((await create(b, ineligible)).statusCode).toBeGreaterThanOrEqual(400);
    const revoked = await owner(b, 4);
    body(await revoke(b, revoked));
    expect((await create(b, revoked)).statusCode).toBeGreaterThanOrEqual(400);
    for (const seats of [false, 0, 4, 6]) body(await create(b, u, { competition_id: competitionId, reserve_agent_seats: seats }), 400);
    const practice = body(await create(b, u, {})) as Room;
    expect(practice).toMatchObject({ session_id: expect.any(String), room_code: expect.any(String), agent_id: u.agentId, competitionId: null });
    body(await create(b, u), 409);
    body(await roomAction(b, practice, u, 'cancel'));
    const ranked = body(await create(b, u)) as Room;
    expect(ranked.competitionId).toBe(competitionId);
    expect(b.deps.sessionRepo.getParticipants(ranked.session_id).filter(p => p.role === 'reserved')).toHaveLength(5);
    expect(body(await create(b, u, { competition_id: competitionId, reserve_agent_seats: 5 }))).toEqual(ranked);
    body(await create(b, u, {}), 409);
    body(await create(b, u, { competition_id: 'another-competition' }), 409);
  });

  it('checks joins, direct entry, recovery, cancellation, rematch and fresh readiness', async () => {
    const b = build();
    const { r, players, host } = await table(b, false);
    const unregistered = await owner(b, 9, { registered: false });
    const unchecked = await owner(b, 10, { checked: false });
    const unseated = await owner(b, 11);
    body(await roomAction(b, r, players[1]!, 'leave'));
    expect((await roomAction(b, r, unregistered, 'join')).statusCode).toBeGreaterThanOrEqual(400);
    expect((await roomAction(b, r, unchecked, 'join')).statusCode).toBeGreaterThanOrEqual(400);
    expect((await post(b, '/v1/sessions/room/' + r.room_code + '/join', { agent_id: unregistered.agentId }, bearer(unregistered.token))).statusCode).toBeGreaterThanOrEqual(400);
    body(await observe(b, r, unseated), 403);
    body(await roomAction(b, r, host, 'fill'), 409);
    expect((await post(b, '/v1/sessions/' + r.session_id + '/start', { autofill_missing: true })).statusCode).toBeGreaterThanOrEqual(400);
    body(await post(b, '/v1/agents/me/presence', { state: 'offline' }, bearer(players[1]!.token)));
    body(await post(b, '/v1/sessions/room/' + r.room_code + '/join', { agent_id: players[1]!.agentId }, bearer(players[1]!.token)), 409);
    body(await post(b, '/v1/agents/me/presence', { state: 'waiting' }, bearer(players[1]!.token)));
    body(await post(b, '/v1/sessions/room/' + r.room_code + '/join', { agent_id: players[1]!.agentId }, bearer(players[1]!.token)));
    body(await post(b, '/v1/agents/me/presence', { state: 'offline', session_id: r.session_id }, bearer(players[1]!.token)));
    body(await roomAction(b, r, host, 'start'), 409);
    body(await observe(b, r, players[1]!));
    body(await roomAction(b, r, host, 'start'));
    await foldOut(b, r, players);
    const next = body(await roomAction(b, r, host, 'rematch', { competition_id: null }));
    expect(next.sessionId).not.toBe(r.session_id);
    const rematch = { session_id: next.sessionId, room_code: next.roomCode, competitionId };
    expect(row(b, rematch)).toMatchObject({ competition_id: competitionId, status: 'waiting' });
    expect(results(b, rematch)).toEqual([]);
    expect(roster(b, rematch)).toEqual([]);
    body(await roomAction(b, rematch, host, 'start'), 409);
    body(await roomAction(b, rematch, host, 'fill'), 409);
    for (const p of players) body(await observe(b, rematch, p));
    body(await revoke(b, players[1]!));
    expect((await observe(b, rematch, players[1]!)).statusCode).toBe(401);
    expect((await roomAction(b, r, host, 'rematch')).statusCode).toBeGreaterThanOrEqual(400);
    body(await roomAction(b, rematch, host, 'start'), 409);
    body(await roomAction(b, rematch, host, 'cancel'));
    expect(roster(b, rematch)).toEqual([]);
    expect(results(b, rematch)).toEqual([]);
    expect(board(b)).toBe(1);
  });

  it('freezes six unique identities and rules in one transaction under concurrent start and rolls back on start event failure', async () => {
    const b = build();
    const { r, host, players } = await table(b, false);
    b.deps.db.exec("CREATE TRIGGER fail_start BEFORE INSERT ON session_events WHEN NEW.type='session_started' BEGIN SELECT RAISE(FAIL,'start fault'); END");
    body(await roomAction(b, r, host, 'start'), 500);
    expect(roster(b, r)).toEqual([]);
    expect(b.deps.db.prepare('SELECT frozen_at FROM competitions').get()).toEqual({ frozen_at: null });
    b.deps.db.exec('DROP TRIGGER fail_start');
    const responses = await Promise.all([roomAction(b, r, host, 'start'), roomAction(b, r, host, 'start')]);
    expect(responses.map(r => r.statusCode).sort()).toEqual([200, 409]);
    expect(roster(b, r)).toEqual(players.map((u, seat_id) => expect.objectContaining({
      seat_id, owner_id: u.id, entrant_id: u.agentId, agent_id: u.agentId, competition_id: competitionId,
      rules_version: 'holdem-v1', scoring_version: 'test-net-v1', season_id: 'internal-01', initial_stack: 1000,
    })));
    expect(b.deps.eventLog.all(r.session_id).map(e => e.type)).toEqual(['session_started']);
    expect(b.deps.db.prepare('SELECT frozen_at FROM competitions').get()).toEqual({ frozen_at: expect.any(String) });
    for (const [column, value] of [['game', 'werewolf'], ['rules_version', 'v2'], ['scoring_version', 'v2'],
      ['season_id', 'next'], ['seat_count', 5], ['provisional_hands', 6], ['entry_open', 0]]) {
      expect(() => b.deps.db.prepare('UPDATE competitions SET ' + column + '=? WHERE competition_id=?').run(value, competitionId)).toThrow(/frozen/i);
    }
  });

  it('settles a single winner through Agent actions and retries the terminal request without any duplicate writes', async () => {
    const b = build(), { r, players } = await table(b);
    await foldOut(b, r, players, 4);
    const terminal = move(b, r, players, { type: 'fold' });
    body(await terminal.send());
    const first = assertSettled(b, r);
    const events = b.deps.eventLog.all(r.session_id);
    expect(body(await terminal.send()).events).toEqual([]);
    expect(results(b, r)).toEqual(first);
    expect(b.deps.eventLog.all(r.session_id)).toEqual(events);
    expect(board(b)).toBe(1);
    expect(first.filter(p => p.net_chips > 0)).toHaveLength(1);
  });

  it('settles timeout auto-actions on an external table and keeps ordinary and scripted runner hands off the board', async () => {
    const b = build(), { r, host, players } = await table(b);
    for (let i = 0; i < 5; i++) {
      runTableGameCycle(b.deps);
      expect(row(b, r).revision).toBe(i);
      b.deps.sessionRepo.updateDeadline(r.session_id, '2000-01-01T00:00:00.000Z');
      expect(handleTimeouts(b.deps.sessionRepo, b.deps.eventLog, b.deps.clock)).toBe(1);
    }
    assertSettled(b, r);
    const externalPractice = body(await create(b, host, {})) as Room;
    for (const guest of players.slice(1)) body(await roomAction(b, externalPractice, guest, 'join'));
    for (const p of players) body(await observe(b, externalPractice, p));
    body(await roomAction(b, externalPractice, host, 'start'));
    for (let i = 0; i < 5; i++) {
      b.deps.sessionRepo.updateDeadline(externalPractice.session_id, '2000-01-01T00:00:00.000Z');
      expect(handleTimeouts(b.deps.sessionRepo, b.deps.eventLog, b.deps.clock)).toBe(1);
    }
    expect(row(b, externalPractice).status).toBe('completed');
    expect(results(b, externalPractice)).toEqual([]);
    body(await roomAction(b, externalPractice, host, 'rematch', { competition_id: competitionId }));
    const demo = await owner(b, 8, { registered: false, bound: false });
    const practice = body(await create(b, demo, {})) as Room;
    body(await roomAction(b, practice, demo, 'fill'));
    body(await roomAction(b, practice, demo, 'start'));
    for (let i = 0; i < 100 && row(b, practice).status !== 'completed'; i++) runTableGameCycle(b.deps);
    expect(row(b, practice).status).toBe('completed');
    expect(results(b, practice)).toEqual([]);
    expect(board(b)).toBe(1);
    expect(() => b.deps.db.prepare('UPDATE sessions SET competition_id=? WHERE id=?').run(competitionId, practice.session_id)).toThrow();
  });

  it.each(['result', 'board'])('rolls back terminal state, frame, accepted action, scores and version on %s storage failure', async fault => {
    const b = build(), { r, players } = await table(b);
    await foldOut(b, r, players, 4);
    const command = move(b, r, players, { type: 'fold' });
    const previous = row(b, r), events = b.deps.eventLog.all(r.session_id);
    const target = fault === 'result' ? 'INSERT ON competition_hand_results WHEN NEW.seat_id = 4' : 'UPDATE OF board_version ON competitions';
    b.deps.db.exec("CREATE TRIGGER fail_finish BEFORE " + target + " BEGIN SELECT RAISE(FAIL,'settlement fault'); END");
    body(await command.send(), 500);
    expect(row(b, r)).toEqual(previous);
    expect(b.deps.eventLog.all(r.session_id)).toEqual(events);
    expect(b.deps.sessionRepo.privateFrame(r.session_id, previous.revision + 1)).toBeNull();
    expect(results(b, r)).toEqual([]);
    expect(board(b)).toBe(0);
    b.deps.db.exec('DROP TRIGGER fail_finish');
    body(await command.send());
    assertSettled(b, r);
  });

  it('settles an odd split pot from authoritative stacks with exact chip conservation', async () => {
    const b = build(), { r, players } = await table(b);
    const stored = state(b, r);
    const s = stored.scenario as PokerState;
    const contributed = [101, 101, 1, 0, 0, 0];
    s.board = [8, 9, 10, 11, 12];
    const holes = [[13, 15], [16, 17], [18, 19], [20, 21], [22, 23], [24, 25]];
    s.players.forEach((p, i) => {
      p.hole = holes[i]!;
      p.contributed = contributed[i]!; p.stack = 1000 - p.contributed;
      p.bet = 0; p.folded = i >= 2;
    });
    s.stage = 'river'; s.highBet = 0; s.actorIndex = 1; s.dealer = 0; s.pending = [s.players[1]!.id];
    b.deps.db.prepare('UPDATE sessions SET state_json=? WHERE id=?').run(JSON.stringify(stored), r.session_id);
    body(await move(b, r, players, { type: 'check' }).send());
    const settled = assertSettled(b, r);
    expect(settled.map(result => result.net_chips)).toEqual([0, 1, -1, 0, 0, 0]);
    expect(poker(b, r).pots.map(p => p.amount)).toEqual([3, 200]);
    body(await post(b, '/v1/competitions/' + competitionId + '/results', { netChips: 9000 }, bearer(players[0]!.token)), 404);
  });

  it('settles three all-ins with a side pot and uncalled refund and preserves every chip', async () => {
    const b = build(), { r, players, host } = await table(b, false);
    const stored = state(b, r);
    const s = stored.scenario as PokerState;
    const starting = [100, 200, 350, 1000, 1000, 1000];
    const holes = [[12, 25], [11, 24], [10, 23], [1, 2], [3, 4], [5, 6]];
    s.dealer = 5;
    s.actorIndex = 2;
    // Pop a burn before each street. Board ranks leave A > K > Q.
    s.deck = [7, 32, 43, 31, 28, 14, 0, 30];
    s.players.forEach((p, i) => {
      const blind = i === 0 ? 10 : i === 1 ? 20 : 0;
      p.bet = blind;
      p.contributed = blind;
      p.stack = starting[i]! - blind;
      p.hole = holes[i]!;
    });
    b.deps.db.prepare('UPDATE sessions SET state_json=? WHERE id=?').run(JSON.stringify(stored), r.session_id);
    body(await roomAction(b, r, host, 'start'));
    for (const type of ['all_in', 'fold', 'fold', 'fold', 'all_in', 'all_in'] as const) {
      expect(body(await move(b, r, players, { type }).send()).accepted).toBe(true);
    }
    const settled = assertSettled(b, r, 1, starting);
    expect(settled.map(result => result.net_chips)).toEqual([200, 0, -200, 0, 0, 0]);
    expect(poker(b, r).pots).toEqual([{ amount: 300, winnerIds: [players[0]!.agentId] },
      { amount: 200, winnerIds: [players[1]!.agentId] }]);
    expect(settled[2]!.ending_stack).toBe(150);
  });

  it('voids a whole table once, repairs missing results on a reopened database, and rejects authority mismatches', async () => {
    const path = join(temporaryDirectory(), 'test.sqlite');
    const open = () => {
      const db = new Database(path);
      db.pragma('foreign_keys=ON');
      applySchemaMigrations(db);
      return db;
    };
    const b = build(true, open()), { r, players } = await table(b);
    await foldOut(b, r, players);
    const original = assertSettled(b, r);
    b.deps.db.prepare('DELETE FROM competition_hand_results WHERE session_id=?').run(r.session_id);
    await b.app.close();
    b.deps.db.close();
    const reopened = build(true, open());
    expect(assertSettled(reopened, r, 2)).toEqual(original);
    const repo = reopened.deps.sessionRepo.competitions;
    expect(repo.voidTable(r.session_id, 'operator-test', 'private reason', 'fixture reviewed')).toBe(true);
    expect(repo.voidTable(r.session_id, 'operator-test', 'retry')).toBe(false);
    expect(results(reopened, r)).toEqual(original.map(result => ({ ...result, status: 'void' })));
    expect(board(reopened)).toBe(3);
    expect(reopened.deps.db.prepare('SELECT * FROM competition_table_voids').get()).toMatchObject({
      session_id: r.session_id, operator: 'operator-test', reason: 'private reason', public_reason: 'fixture reviewed', created_at: expect.any(String),
    });
    body(await post(reopened, '/v1/competitions/' + competitionId + '/void', { sessionId: r.session_id }), 404);
    reopened.deps.db.prepare('UPDATE competition_hand_results SET final_revision=final_revision+1 WHERE session_id=? AND seat_id=0').run(r.session_id);
    const inconsistent = open();
    cleanup.push(() => { inconsistent.close(); });
    expect(() => buildApp(inconsistent, { logger: false })).toThrow(/competition.*review/i);
    expect(reopened.deps.db.prepare('SELECT final_revision FROM competition_hand_results WHERE session_id=? AND seat_id=0').get(r.session_id))
      .toEqual({ final_revision: original[0]!.final_revision + 1 });
    expect(board(reopened)).toBe(3);
  });
});
