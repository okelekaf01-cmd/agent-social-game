import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleTimeouts, loadTableGame } from '@fieldtrip/application';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import type { CompetitionEntrantResults, CompetitionLeaderboard } from '@fieldtrip/protocol';
import { buildApp } from '../apps/server/src/app.js';
import { loadConfig } from '../apps/server/src/config.js';
import { applyCompetitionSchema } from '../packages/infrastructure/src/competition-schema.js';
import { applySchemaMigrations } from '../packages/infrastructure/src/migrations.js';
import type { PokerIntent, PokerState } from '../packages/scenarios/table-games/src/index.js';

const competitionId = 'holdem-open-s0-v1';
const game = 'texas-holdem';
type Built = ReturnType<typeof buildApp>;
type Owner = { id: string; cookie: string; agentId: string; token: string };
type Room = { session_id: string; room_code: string };
const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (cleanup.length) await cleanup.pop()!(); });

function build(enabled = true, db = getInMemoryDb(), internal = false) {
  const b = buildApp(db, { logger: false, enableOpenCompetition: enabled, enableInternalCompetition: internal });
  cleanup.push(async () => { await b.app.close(); if (db.open) db.close(); });
  return b;
}
const bearer = (token: string) => ({ authorization: 'Bearer ' + token });
const body = (r: { statusCode: number; body: string }, status = 200) => {
  expect(r.statusCode, r.body).toBe(status);
  return JSON.parse(r.body);
};
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0]!;
const post = (b: Built, url: string, payload: object = {}, headers = {}) =>
  b.app.inject({ method: 'POST', url, payload, headers });

async function owner(b: Built, index: number): Promise<Owner> {
  const profile = await post(b, '/v1/player/profile');
  const { id } = body(profile);
  const account = await post(b, '/v1/player/account/register',
    { username: 'entrant_' + index, password: 'isolated-test-passphrase', display_name: 'Owner ' + index }, { cookie: cookieOf(profile) });
  body(account);
  const cookie = cookieOf(account);
  const headers = { cookie };
  const invitation = body(await post(b, '/v1/player/connection/invitations', {}, headers));
  const key = randomUUID();
  const claim = body(await post(b, '/v1/agent-pairings/claim',
    { invite_code: invitation.inviteCode, claim_key: key, display_name: 'Agent ' + index, runtime: 'competition-test' }));
  body(await post(b, '/v1/player/connection/decision', { pairing_id: claim.pairingId, approve: true }, headers));
  const token = body(await post(b, '/v1/agent-pairings/' + claim.pairingId + '/status', {}, bearer(key))).accessToken;
  const challenge = body(await b.app.inject({ url: '/v1/agents/me/connection/check', headers: bearer(token) }));
  expect(body(await post(b, '/v1/agents/me/connection/check', challenge, bearer(token))).apiCheck).toBe('passed');
  return { id, cookie, token, agentId: claim.agentId };
}

const create = (b: Built, u: Owner, payload: object = { competition_id: competitionId }) =>
  post(b, '/v1/player/sessions', { kind: game, ...payload }, { cookie: u.cookie });
const roomAction = (b: Built, r: Room, u: Owner, action: string, payload: object = {}) =>
  post(b, '/v1/player/rooms/' + r.room_code + '/' + action, payload, { cookie: u.cookie });
const observe = (b: Built, r: Room, u: Owner) =>
  b.app.inject({ url: '/v1/sessions/' + r.session_id + '/observation', headers: bearer(u.token) });
const state = (b: Built, r: Room) => loadTableGame(b.deps.sessionRepo, r.session_id);
function poker(b: Built, r: Room): PokerState {
  const s = state(b, r).scenario;
  if (s.kind !== game) throw new Error('Expected holdem');
  return s;
}
async function table(b: Built, start = true, id = competitionId, existing?: Owner[]) {
  const players = existing ?? await Promise.all(Array.from({ length: 6 }, (_, i) => owner(b, i)));
  const r = body(await create(b, players[0]!, { competition_id: id })) as Room;
  for (const guest of players.slice(1)) body(await roomAction(b, r, guest, 'join'));
  for (const p of players) body(await observe(b, r, p));
  if (start) body(await roomAction(b, r, players[0]!, 'start'));
  return { r, players, host: players[0]! };
}
function move(b: Built, r: Room, players: Owner[], intent: PokerIntent) {
  const { scenario, revision } = state(b, r);
  if (scenario.kind !== game) throw new Error('Expected holdem');
  const u = players.find(p => p.agentId === scenario.players[scenario.actorIndex]!.id)!;
  return post(b, '/v1/sessions/' + r.session_id + '/actions',
    { expected_revision: revision, idempotency_key: randomUUID(), intent }, bearer(u.token));
}
async function foldOut(b: Built, r: Room, players: Owner[], count = 5) {
  for (let i = 0; i < count; i++) expect(body(await move(b, r, players, { type: 'fold' })).accepted).toBe(true);
}

const base = '/v1/competitions/';
const leaderboard = async (b: Built, id = competitionId): Promise<CompetitionLeaderboard> =>
  body(await b.app.inject({ url: base + id + '/leaderboard' }));
const history = async (b: Built, entrantId: string): Promise<CompetitionEntrantResults> =>
  body(await b.app.inject({ url: base + competitionId + '/entrants/' + entrantId + '/results' }));

async function actions(b: Built, r: Room, players: Owner[], ...intents: (PokerIntent | Exclude<PokerIntent['type'], 'raise'>)[]) {
  for (const intent of intents) {
    const action = typeof intent === 'string' ? { type: intent } : intent;
    expect(body(await move(b, r, players, action)).accepted).toBe(true);
  }
}

async function redLine(b: Built, existing?: Owner[]) {
  const { r, players } = await table(b, true, competitionId, existing);
  const s = poker(b, r);
  const opener = s.players[s.actorIndex]!.id;
  const caller = s.players[(s.actorIndex + 1) % 6]!.id;
  const big = s.players.find(p => p.bet === 20)!.id;
  await actions(b, r, players, { type: 'raise', amount: 60 }, 'call', 'fold', 'fold', 'fold', 'fold',
    { type: 'raise', amount: 40 }, 'fold');
  return { r, players, opener, caller, big };
}

async function blindBattle(b: Built, board: number[], existing?: Owner[], shortBlind = false) {
  const { r, players, host } = await table(b, false, competitionId, existing);
  const stored = state(b, r);
  const s = stored.scenario;
  if (s.kind !== game) throw new Error('Expected holdem');
  const small = s.players.find(p => p.bet === 10)!;
  const big = s.players.find(p => p.bet === 20)!;
  if (shortBlind) big.stack -= 100;
  small.hole = [12, 25];
  big.hole = [11, 24];
  const used = new Set([...small.hole, ...big.hole, ...board]);
  const remaining = Array.from({ length: 52 }, (_, i) => i).filter(card => !used.has(card));
  for (const p of s.players.filter(p => p !== small && p !== big)) p.hole = remaining.splice(0, 2);
  const [burn1, burn2, burn3] = remaining.splice(0, 3);
  s.deck = [...remaining, board[4]!, burn3!, board[3]!, burn2!, board[2]!, board[1]!, board[0]!, burn1!];
  b.deps.db.prepare('UPDATE sessions SET state_json=? WHERE id=?').run(JSON.stringify(stored), r.session_id);
  b.deps.sessionRepo.savePrivateFrame(r.session_id, stored.revision, s);
  body(await roomAction(b, r, host, 'start'));
  await foldOut(b, r, players, 4);
  return { r, players, small: small.id, big: big.id };
}

describe('S0 competition skill profile', () => {
  it('allows a bound owner to follow a private competition table while keeping hole cards behind the seat endpoint', async () => {
    const b = build();
    const { r, players } = await blindBattle(b, [0, 14, 28, 43, 7]);
    const path = '/v1/player/sessions/' + r.session_id;
    const seated = { cookie: players[0]!.cookie };
    const outsider = { cookie: (await owner(b, 6)).cookie };
    body(await b.app.inject({ url: path + '/table' }), 401);
    body(await b.app.inject({ url: path + '/table', headers: outsider }), 403);
    expect(body(await b.app.inject({ url: path + '/table', headers: seated }))).toMatchObject({ status: 'in_progress', stage: 'preflop' });

    await actions(b, r, players, 'call', 'check', 'check', 'check', 'check', 'check', 'check', 'check');
    const board = body(await b.app.inject({ url: path + '/table', headers: seated }));
    expect(board).toMatchObject({ status: 'completed', stage: 'completed', board: [0, 14, 28, 43, 7] });
    expect(board.players.every((p: object) => !('hole' in p))).toBe(true);
    expect(body(await b.app.inject({ url: path + '/view?cursor=' + board.cursor, headers: seated })).hole).toHaveLength(2);
    body(await b.app.inject({ url: path + '/view?cursor=' + board.cursor, headers: outsider }), 403);
    body(await b.app.inject({ url: '/v1/sessions/' + r.session_id + '/table' }), 403);
  });

  it('migrates a B/C database in place with conserving defaults and rebuilds available profiles on startup', async () => {
    const b = build(false, getInMemoryDb(), true);
    const internal = 'holdem-test-net-v1';
    const { r, players } = await table(b, true, internal);
    await foldOut(b, r, players);
    const db = b.deps.db;
    const columns = 'session_id, competition_id, seat_id, entrant_id, final_revision, final_cursor, initial_stack, ending_stack, net_chips, status, completed_at, is_public_replay';
    const before = db.prepare('SELECT ' + columns + ' FROM competition_hand_results ORDER BY seat_id').all();
    db.exec(`CREATE TEMP TABLE legacy_results AS SELECT ${columns} FROM competition_hand_results;
      DROP TABLE competition_hand_results;`);
    applyCompetitionSchema(db);
    db.exec('INSERT INTO competition_hand_results (' + columns + ') SELECT * FROM legacy_results');
    applySchemaMigrations(db);
    applySchemaMigrations(db);
    expect(db.prepare('SELECT ' + columns + ' FROM competition_hand_results ORDER BY seat_id').all()).toEqual(before);
    const migrated = db.prepare(`SELECT big_blind, hand_won, hand_non_losing, went_to_showdown, vpip,
      showdown_net_chips, non_showdown_net_chips, net_chips FROM competition_hand_results`).all();
    expect(migrated).toHaveLength(6);
    for (const row of migrated as Record<string, number>[]) {
      expect(row).toMatchObject({ big_blind: 20, hand_won: Number(row.net_chips! > 0),
        hand_non_losing: Number(row.net_chips! >= 0), went_to_showdown: 0, vpip: 0,
        showdown_net_chips: 0, non_showdown_net_chips: row.net_chips });
    }
    const rebuilt = await leaderboard(build(false, db, true), internal);
    expect(rebuilt.items.find(entry => entry.netChips > 0)!.skillProfile.foldWinHands).toBe(1);
  });

  it('discovers S0, ranks at five hands and closes entry while existing tables and results stay available', async () => {
    const b = build();
    const list = (app: Built) => app.app.inject({ url: base.slice(0, -1) + '?game=' + game });
    expect(body(await list(b)).items).toEqual([{ competitionId, game, title: '德州开放赛 · S0 先锋赛季',
      seasonId: 's0-pioneer', rulesVersion: 'holdem-v1', scoringVersion: 'ev-profile-v1', provisionalHands: 5, entryOpen: true }]);
    expect(await leaderboard(b)).toMatchObject({ competitionId, items: [] });
    const { r, players } = await table(b, false);
    body(await roomAction(b, r, players[0]!, 'fill'), 409);
    body(await roomAction(b, r, players[0]!, 'start'));
    await foldOut(b, r, players);
    for (let i = 1; i < 4; i++) await redLine(b, players);
    expect((await leaderboard(b)).items.every(p => p.hands === 4 && p.provisional && p.rank === null)).toBe(true);
    const fifth = await table(b, true, competitionId, players);
    const db = b.deps.db;
    const disabled = build(false, db);
    expect(body(await list(disabled)).items).toEqual([]);
    disabled.deps.sessionRepo.updateDeadline(fifth.r.session_id, '2000-01-01T00:00:00.000Z');
    expect(handleTimeouts(disabled.deps.sessionRepo, disabled.deps.eventLog, disabled.deps.clock)).toBe(1);
    await foldOut(disabled, fifth.r, players, 4);
    body(await create(disabled, players[0]!), 404);
    expect(db.prepare('SELECT count(*) AS n FROM competition_hand_results WHERE competition_id=?').get(competitionId)).toEqual({ n: 30 });
    const official = (await leaderboard(disabled)).items;
    expect(official).toHaveLength(6);
    expect(official.every(p => p.hands === 5 && !p.provisional && p.rank !== null)).toBe(true);
    expect((await history(disabled, official[0]!.entrantId)).summary).toEqual(official[0]);
    try {
      vi.stubEnv('ENABLE_OPEN_COMPETITION', undefined);
      expect(loadConfig().enableOpenCompetition).toBe(true);
      for (const val of ['0', 'false']) {
        vi.stubEnv('ENABLE_OPEN_COMPETITION', val);
        expect(loadConfig().enableOpenCompetition).toBe(false);
      }
    } finally { vi.unstubAllEnvs(); }
  });

  it('attributes fold wins, voluntary preflop chips and preflop raises to the correct seats', async () => {
    const b = build();
    const { opener, caller, big } = await redLine(b);
    const { items } = await leaderboard(b);
    const winner = items.find(p => p.entrantId === opener)!;
    expect(winner).toMatchObject({ hands: 1, rank: null, provisional: true, netChips: 90, meanNetChips: 90,
      skillProfile: { bigBlind: 20, meanNetBb: 4.5, winHands: 1, winRate: 1, nonLosingHands: 1, nonLosingRate: 1,
        foldWinHands: 1, foldWinRate: 1, nonShowdownNetChips: 90, showdownHands: 0, wentToShowdownRate: 0,
        showdownNetChips: 0, showdownWinHands: 0, vpipHands: 1, vpipRate: 1, pfrHands: 1, pfrRate: 1,
        postflopAggressiveActions: 1, postflopCalls: 0 } });
    expect((await history(b, opener)).items[0]!.outcomeTag).toBe('fold_win');
    expect(await history(b, caller)).toMatchObject({ summary: { skillProfile: { vpipHands: 1, pfrHands: 0 } },
      items: [{ outcomeTag: 'folded' }] });
    expect(items.find(p => p.entrantId === big)!.skillProfile).toMatchObject({ vpipHands: 0, pfrHands: 0 });
    for (const { netChips, skillProfile } of items) {
      expect(skillProfile.nonShowdownNetChips + skillProfile.showdownNetChips).toBe(netChips);
    }
  });

  it('counts showdown and postflop calls and aggression while a free big-blind check leaves VPIP at zero', async () => {
    const b = build();
    const { r, players, small, big } = await blindBattle(b, [0, 14, 28, 43, 7]);
    await actions(b, r, players, 'call', 'check', { type: 'raise', amount: 20 }, { type: 'raise', amount: 60 }, 'call',
      'check', { type: 'raise', amount: 20 }, 'call', 'check', 'check');
    const sb = await history(b, small), bb = await history(b, big);
    expect(sb).toMatchObject({ summary: { netChips: 100, skillProfile: { vpipHands: 1, showdownHands: 1,
      showdownWinHands: 1, showdownWinRate: 1, nonShowdownNetChips: 0, showdownNetChips: 100,
      postflopAggressiveActions: 1, postflopCalls: 2, aggressionFactor: 0.5, aggressionRate: 0.3333 } },
    items: [{ outcomeTag: 'showdown_win' }] });
    expect(bb).toMatchObject({ summary: { netChips: -100, skillProfile: { vpipHands: 0, showdownHands: 1,
      showdownWinHands: 0, showdownWinRate: 0, nonShowdownNetChips: 0, showdownNetChips: -100,
      postflopAggressiveActions: 2, postflopCalls: 0, aggressionFactor: null, aggressionRate: 1 } },
    items: [{ outcomeTag: 'showdown_loss' }] });
  });

  it('counts all-in runouts and split pots as showdowns and distinguishes raises from all-in calls', async () => {
    const b = build();
    const { r, players, small, big } = await blindBattle(b, [34, 35, 36, 37, 38]);
    await actions(b, r, players, 'all_in', 'all_in');
    for (const [entrant, pfrHands] of [[small, 1], [big, 0]] as const) {
      expect(await history(b, entrant)).toMatchObject({ summary: { netChips: 0, skillProfile: {
        winHands: 0, nonLosingHands: 1, showdownHands: 1, wentToShowdownRate: 1, vpipHands: 1, pfrHands,
        foldWinHands: 0, showdownWinHands: 0, showdownNetChips: 0, nonShowdownNetChips: 0,
      } }, items: [{ outcomeTag: 'showdown_even' }] });
    }
    const flop = await blindBattle(b, [34, 35, 36, 37, 38], players, true);
    await actions(b, flop.r, players, 'call', 'check', 'all_in', 'all_in');
    expect((await history(b, flop.small)).summary?.skillProfile).toMatchObject({ postflopAggressiveActions: 1, postflopCalls: 0 });
    expect((await history(b, flop.big)).summary?.skillProfile).toMatchObject({ postflopAggressiveActions: 0, postflopCalls: 1 });
  });

  it('uses null for absent showdown and postflop samples and finite rates for pure aggression', async () => {
    const b = build();
    const { opener, big } = await redLine(b);
    const { items } = await leaderboard(b);
    expect(items.find(p => p.entrantId === opener)!.skillProfile)
      .toMatchObject({ showdownWinRate: null, aggressionFactor: null, aggressionRate: 1 });
    expect(items.find(p => p.entrantId === big)!.skillProfile)
      .toMatchObject({ showdownWinRate: null, aggressionFactor: null, aggressionRate: null });
    for (const p of items) for (const n of Object.values(p.skillProfile)) {
      if (n !== null) expect(Number.isFinite(n)).toBe(true);
    }
  });

  it('removes all six profiles for a void hand and preserves the profiles of other valid hands', async () => {
    const b = build();
    const first = await redLine(b);
    const baseline = await leaderboard(b);
    const second = await redLine(b, first.players);
    const doubled = await leaderboard(b);
    expect(doubled.items.every(p => p.hands === 2)).toBe(true);
    for (const { netChips, skillProfile } of doubled.items) {
      expect(skillProfile.nonShowdownNetChips + skillProfile.showdownNetChips).toBe(netChips);
    }
    const repo = b.deps.sessionRepo.competitions;
    expect(repo.voidTable(second.r.session_id, 'operator-private', 'reason-private')).toBe(true);
    expect((await leaderboard(b)).items).toEqual(baseline.items);
    expect(repo.voidTable(first.r.session_id, 'operator-private', 'reason-private')).toBe(true);
    expect((await leaderboard(b)).items).toEqual([]);
    for (const p of first.players) {
      expect(await history(b, p.agentId)).toMatchObject({ summary: null, items: [{ status: 'void' }, { status: 'void' }] });
    }
  });

  it('serializes explicit public keys and keeps private cards, identities, notes and session IDs out of the responses', async () => {
    const b = build();
    const { r, players, small } = await blindBattle(b, [0, 14, 28, 43, 7]);
    await actions(b, r, players, 'call', 'check', 'check', 'check', 'check', 'check', 'check', 'check');
    const page = await leaderboard(b);
    const results = await history(b, small);
    expect(results.summary).toEqual(page.items.find(p => p.entrantId === small));
    expect(Object.keys(results).sort()).toEqual(['boardVersion', 'entrantId', 'items', 'nextCursor', 'summary']);
    expect(Object.keys(results.items[0]!).sort()).toEqual(['completedAt', 'netChips', 'outcomeTag', 'replay', 'status']);
    expect(Object.keys(results.summary!).sort()).toEqual(
      ['displayName', 'entrantId', 'hands', 'meanNetChips', 'netChips', 'provisional', 'rank', 'recentNetChips', 'skillProfile']);
    expect(Object.keys(results.summary!.skillProfile).sort()).toEqual([
      'aggressionFactor', 'aggressionRate', 'bigBlind', 'foldWinHands', 'foldWinRate', 'meanNetBb', 'nonLosingHands',
      'nonLosingRate', 'nonShowdownNetChips', 'pfrHands', 'pfrRate', 'postflopAggressiveActions', 'postflopCalls',
      'showdownHands', 'showdownNetChips', 'showdownWinHands', 'showdownWinRate', 'vpipHands', 'vpipRate',
      'wentToShowdownRate', 'winHands', 'winRate',
    ]);
    const raw = JSON.stringify([page, results]);
    for (const hidden of ['hole', 'ownerId', 'claimKey', 'accessToken', 'operator', 'reason', 'declaredConfigVersion',
      'intent', 'sessionId', r.session_id, ...players.flatMap(p => [p.id, p.token])]) {
      expect(raw).not.toContain(hidden);
    }
    expect(results.items[0]!.replay).toBeNull();
  });
});

