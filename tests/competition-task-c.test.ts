import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { loadTableGame } from '@fieldtrip/application';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import { buildApp } from '../apps/server/src/app.js';
import { listenForTest } from './http-listener.js';

const competition = 'holdem-test-net-v1';
const base = '/v1/competitions/';
const sameTime = '2026-11-23T08:00:00.000Z';
type Built = ReturnType<typeof buildApp>;
type Owner = { id: string; cookie: string; agentId: string; token: string };
type Room = { session_id: string; room_code: string };
type Item = { entrantId: string; displayName: string; rank: number | null; provisional: boolean;
  hands: number; netChips: number; meanNetChips: number; recentNetChips: number[] };
type Board = { items: Item[]; boardVersion: number; nextCursor: string | null };
const apps: Built[] = [];
afterEach(async () => {
  for (const b of apps.splice(0).reverse()) { await b.app.close(); if (b.deps.db.open) b.deps.db.close(); }
});

function setup(internal = true) {
  const b = buildApp(getInMemoryDb(), { logger: false, enableInternalCompetition: internal });
  apps.push(b);
  return b;
}
function body<T = any>(r: { statusCode: number; body: string }, status = 200): T {
  expect(r.statusCode, r.body).toBe(status);
  return JSON.parse(r.body) as T;
}
const bearer = (token: string) => ({ authorization: 'Bearer ' + token });
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0]!;
const post = (b: Built, url: string, payload: object = {}, headers = {}) => b.app.inject({ method: 'POST', url, payload, headers });
const board = (b: Built, query = '', id = competition) => b.app.inject({ url: base + id + '/leaderboard' + query });
const results = (b: Built, entrant: string, query = '', id = competition) =>
  b.app.inject({ url: base + id + '/entrants/' + entrant + '/results' + query });
const ranked = async (b: Built, query = '', id = competition) => body<Board>(await board(b, query, id));
const next = (cursor: string | null, limit = 1) => '?limit=' + limit + '&cursor=' + encodeURIComponent(cursor!);
const expectChanged = (r: { statusCode: number; body: string }) => expect(body(r, 409).error.code).toBe('leaderboard_changed');

function addCompetition(b: Built, id: string, published = false) {
  b.deps.db.prepare(`INSERT INTO competitions (competition_id,title,game,season_id,rules_version,scoring_version,
    provisional_hands,seat_count,entry_open,is_public) VALUES (?,?,'texas-holdem','internal-02','holdem-v1','test-net-v1',5,6,0,?)`)
    .run(id, 'Empty fixture', published ? 1 : 0);
}

// Query fixtures isolate mathematical and pagination edge cases from the dealer.
function seed(b: Built, entrant: string, hands: readonly number[], name = entrant, id = competition) {
  const { db, agentRepo, playerRepo } = b.deps;
  const owner = 'fixture-owner-' + entrant;
  if (!agentRepo.findById(entrant)) {
    agentRepo.insert(entrant, name, {}, 'token-' + entrant);
    playerRepo.insert(owner, 'Fixture Owner', entrant, 'cookie-' + entrant, sameTime);
    playerRepo.register(owner, 'login-' + entrant, 'fixture-hash', 'Fixture Owner');
  }
  for (const net of hands) {
    const seq = (db.prepare('SELECT count(*) AS n FROM sessions').get() as { n: number }).n + 1;
    const session = 'fixture-private-' + String(seq).padStart(5, '0');
    const room = seq.toString(16).padStart(6, '0');
    const initial = Math.max(1000, -net);
    db.prepare(`INSERT INTO sessions (id,room_code,scenario_id,visibility,status,host_token_hash,deadline,
      created_at,completed_at,competition_id) VALUES (?,?,'texas-holdem','private','completed','fixture',?,?,?,?)`)
      .run(session, room, sameTime, sameTime, sameTime, id);
    db.prepare(`INSERT INTO competition_rosters
      (session_id,competition_id,rules_version,scoring_version,season_id,seat_id,entrant_id,agent_id,owner_id,initial_stack,declared_config_version,frozen_at)
      VALUES (?,?,'holdem-v1','test-net-v1','internal-01',0,?,?,?,?,?,?)`).run(session, id, entrant, entrant, owner, initial, 'internal-model-config', sameTime);
    db.prepare(`INSERT INTO competition_hand_results
      (session_id,competition_id,seat_id,entrant_id,final_revision,final_cursor,initial_stack,ending_stack,net_chips,status,completed_at,is_public_replay)
      VALUES (?,?,0,?,5,11,?,?,?,'valid',?,0)`).run(session, id, entrant, initial, initial + net, net, sameTime);
    db.prepare('UPDATE competitions SET board_version=board_version+1 WHERE competition_id=?').run(id);
  }
}

async function pair(b: Built, u: Owner, displayName: string): Promise<Owner> {
  const headers = { cookie: u.cookie };
  const invite = body(await post(b, '/v1/player/connection/invitations', {}, headers));
  const key = randomUUID();
  const claim = body(await post(b, '/v1/agent-pairings/claim', {
    invite_code: invite.inviteCode, claim_key: key, display_name: displayName, runtime: 'competition-c-test',
  }));
  body(await post(b, '/v1/player/connection/decision', { pairing_id: claim.pairingId, approve: true }, headers));
  const token = body(await post(b, '/v1/agent-pairings/' + claim.pairingId + '/status', {}, bearer(key))).accessToken;
  const challenge = body(await b.app.inject({ url: '/v1/agents/me/connection/check', headers: bearer(token) }));
  body(await post(b, '/v1/agents/me/connection/check', challenge, bearer(token)));
  return { ...u, agentId: claim.agentId, token };
}
async function account(b: Built, name: string) {
  const profile = await post(b, '/v1/player/profile');
  const { id, agentId } = body(profile);
  const registered = await post(b, '/v1/player/account/register', {
    username: name, password: 'isolated-test-passphrase', display_name: name,
  }, { cookie: cookieOf(profile) });
  body(registered);
  return { id, cookie: cookieOf(registered), agentId, token: '' };
}
const seats = (b: Built) => Promise.all(Array.from({ length: 6 }, async (_, i) => pair(b, await account(b, 'owner_' + i), 'Same Name')));
async function table(b: Built, players: Owner[], publicReplay?: boolean) {
  const host = players[0]!;
  const r = body<Room>(await post(b, '/v1/player/sessions',
    { kind: 'texas-holdem', competition_id: competition, ...(publicReplay === undefined ? {} : { public_replay: publicReplay }) },
    { cookie: host.cookie }));
  for (const u of players.slice(1)) body(await post(b, '/v1/player/rooms/' + r.room_code + '/join', {}, { cookie: u.cookie }));
  for (const u of players) body(await b.app.inject({ url: '/v1/sessions/' + r.session_id + '/observation', headers: bearer(u.token) }));
  body(await post(b, '/v1/player/rooms/' + r.room_code + '/start', {}, { cookie: host.cookie }));
  return r;
}
function move(b: Built, r: Room, players: Owner[], fold = true) {
  const { scenario, revision } = loadTableGame(b.deps.sessionRepo, r.session_id);
  if (scenario.kind !== 'texas-holdem') throw new Error('Expected poker');
  const current = scenario.players[scenario.actorIndex]!;
  const u = players.find(p => p.agentId === current.id)!;
  const type = fold ? 'fold' : scenario.highBet > current.bet ? 'call' : 'check';
  return post(b, '/v1/sessions/' + r.session_id + '/actions', {
    expected_revision: revision, idempotency_key: randomUUID(), intent: { type },
  }, bearer(u.token));
}
async function play(b: Built, r: Room, players: Owner[], fold = true) {
  for (let i = 0; i < 32 && b.deps.sessionRepo.findById(r.session_id)!.status === 'in_progress'; i++) body(await move(b, r, players, fold));
  expect(b.deps.sessionRepo.findById(r.session_id)!.status).toBe('completed');
}
async function settleHeadsUp(b: Built, r: Room, players: Owner[], net: number) {
  const stored = loadTableGame(b.deps.sessionRepo, r.session_id);
  const game = stored.scenario;
  if (game.kind !== 'texas-holdem') throw new Error('Expected poker');
  game.stage = 'river';
  game.board = [0, 14, 28, 43, 7];
  game.highBet = 0;
  game.actorIndex = 1;
  game.pending = [game.players[1]!.id];
  const winning = [12, 25], losing = [11, 24];
  const holes = [net > 0 ? winning : losing, net > 0 ? losing : winning, [1, 2], [3, 4], [5, 6], [8, 9]];
  for (const [i, player] of game.players.entries()) {
    player.folded = i > 1;
    player.hole = holes[i]!;
    player.contributed = i > 1 ? 0 : Math.abs(net);
    player.stack = 1000 - player.contributed;
    player.bet = 0;
  }
  b.deps.db.prepare('UPDATE sessions SET state_json=? WHERE id=?').run(JSON.stringify(stored), r.session_id);
  await play(b, r, players, false);
}

describe('competition task C', () => {
  it('ranks exact fractions even when floating-point averages collide and places provisionals after every official rank', async () => {
    const b = setup();
    seed(b, 'new', [120, -40]);
    seed(b, 'one', [500]);
    seed(b, 'negative', [-20, -20, -20, -20, -20]);
    seed(b, 'small-five', [1, 0, 0, 0, 0]);
    seed(b, 'small-six', [1, 0, 0, 0, 0, 0]);
    const x = 1_500_000_000_000_000;
    expect((x * 5 + 1) / 5).toBe((x * 6 + 1) / 6);
    seed(b, 'z-exact-higher', [x + 1, x, x, x, x]);
    seed(b, 'a-exact-lower', [x + 1, x, x, x, x, x]);
    const page = await ranked(b);
    expect(page.items.map(p => p.entrantId)).toEqual(['z-exact-higher', 'a-exact-lower', 'small-five', 'small-six', 'negative', 'one', 'new']);
    expect(page.items.map(p => p.rank)).toEqual([1, 2, 3, 4, 5, null, null]);
    expect(page.items[3]!.meanNetChips).toBe(0.166667);
    expect(page.items.at(-1)).toEqual({ entrantId: 'new', displayName: 'new', rank: null, provisional: true,
      hands: 2, netChips: 80, meanNetChips: 40, recentNetChips: [-40, 120], skillProfile: expect.any(Object) });
  });

  it('uses competition ranks 1, 1, 3 and entrant-ID order in both tie groups', async () => {
    const b = setup();
    seed(b, 'z-tie', [2, 0, 0, 0, 0]);
    seed(b, 'a-tie', [4, ...Array<number>(9).fill(0)]);
    seed(b, 'third', [1, 0, 0, 0, 0]);
    seed(b, 'y-provisional', [2, 0]);
    seed(b, 'b-provisional', [1]);
    expect((await ranked(b)).items.map(({ entrantId, rank, provisional }) => [entrantId, rank, provisional]))
      .toEqual([['a-tie', 1, false], ['z-tie', 1, false], ['third', 3, false], ['b-provisional', null, true], ['y-provisional', null, true]]);
  });

  it('takes five valid hands by time and session descending and excludes entrants after a whole-table void', async () => {
    const b = setup();
    seed(b, 'recent', [1, 2, 3, 4, 5, 6, 7]);
    b.deps.db.prepare("UPDATE competition_hand_results SET completed_at='2026-11-24T08:00:00.000Z' WHERE net_chips=1").run();
    b.deps.db.prepare("UPDATE competition_hand_results SET status='void' WHERE net_chips=6").run();
    expect((await ranked(b)).items[0]!.recentNetChips).toEqual([1, 7, 5, 4, 3]);
    const players = await seats(b), r = await table(b, players);
    await play(b, r, players);
    expect(b.deps.sessionRepo.competitions.voidTable(r.session_id, 'operator-private', 'investigation')).toBe(true);
    expect((await ranked(b)).items.map(p => p.entrantId)).toEqual(['recent']);
  });

  it('recomputes the average on whole-table void and repeat reads and void retries are idempotent', async () => {
    const b = setup(), players = await seats(b), entrant = players[0]!.agentId;
    const a = await table(b, players); await settleHeadsUp(b, a, players, 120);
    const z = await table(b, players); await settleHeadsUp(b, z, players, -40);
    const before = await ranked(b);
    expect(before.items.find(p => p.entrantId === entrant)).toMatchObject({ hands: 2, netChips: 80, meanNetChips: 40 });
    expect(await ranked(b)).toEqual(before);
    expect(b.deps.sessionRepo.competitions.voidTable(z.session_id, 'operator-private', 'investigation')).toBe(true);
    const after = await ranked(b);
    expect(after.boardVersion).toBe(before.boardVersion + 1);
    expect(after.items.find(p => p.entrantId === entrant)).toMatchObject({ hands: 1, netChips: 120, meanNetChips: 120 });
    expect(b.deps.sessionRepo.competitions.voidTable(z.session_id, 'operator-private', 'repeat')).toBe(false);
    expect(await ranked(b)).toEqual(after);
  });

  it('paginates global ranks across ties, rejects forged scopes and bounds the page size', async () => {
    const b = setup();
    seed(b, 'first', [15, 0, 0, 0, 0]);
    seed(b, 'tied-b', [10, 0, 0, 0, 0]);
    seed(b, 'tied-a', [10, 0, 0, 0, 0]);
    seed(b, 'last', [5, 0, 0, 0, 0]);
    const full = await ranked(b);
    const first = await ranked(b, '?limit=2');
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await ranked(b, next(first.nextCursor, 2));
    expect([...first.items, ...second.items]).toEqual(full.items);
    expect(second.items[0]).toMatchObject({ entrantId: 'tied-b', rank: 2 });
    expect(second.nextCursor).toBeNull();
    addCompetition(b, 'published-elsewhere', true);
    body(await board(b, next(first.nextCursor, 2), 'published-elsewhere'), 400);
    const [serialized, signature] = first.nextCursor!.split('.');
    const forged = (serialized![0] === 'a' ? 'b' : 'a') + serialized!.slice(1) + '.' + signature;
    for (const query of ['?limit=0', '?limit=-1', '?limit=101', '?limit=1.5', '?cursor=garbage',
      next(first.nextCursor, 1), next(first.nextCursor + 'a', 2), next(forged, 2)]) body(await board(b, query), 400);
    for (let i = 0; i < 20; i++) seed(b, 'more-' + i, [0]);
    expect((await ranked(b)).items).toHaveLength(20);
    expect((await ranked(b, '?limit=100')).items).toHaveLength(24);
  });

  it('invalidates old pages on name changes and hidden identity while keeping same names and re-pairings separate', async () => {
    const b = setup(), players = await seats(b);
    const a = await table(b, players); await play(b, a, players);
    const [old, other] = players;
    const page = await ranked(b, '?limit=1');
    expect((await ranked(b)).items.filter(p => p.displayName === 'Same Name').map(p => p.entrantId)).toEqual(expect.arrayContaining([old!.agentId, other!.agentId]));
    const rename = await b.app.inject({ method: 'PATCH', url: '/v1/agents/' + old!.agentId, payload: { display_name: 'Renamed' }, headers: bearer(old!.token) });
    expect(rename.statusCode).toBe(204);
    expectChanged(await board(b, next(page.nextCursor)));
    const second = await table(b, players); await play(b, second, players);
    body(await b.app.inject({ method: 'DELETE', url: '/v1/player/connection', headers: { cookie: old!.cookie } }));
    players[0] = await pair(b, old!, 'Same Name');
    const third = await table(b, players); await play(b, third, players);
    const items = (await ranked(b)).items;
    expect(items.find(p => p.entrantId === old!.agentId)).toMatchObject({ displayName: 'Renamed', hands: 2 });
    expect(items.find(p => p.entrantId === players[0]!.agentId)).toMatchObject({ displayName: 'Same Name', hands: 1 });
    expect(items.find(p => p.entrantId === other!.agentId)).toMatchObject({ displayName: 'Same Name', hands: 3 });
    const beforeHide = await ranked(b, '?limit=1');
    expect(b.deps.sessionRepo.competitions.setLeaderboardIdentityHidden(old!.agentId, true)).toBe(true);
    expectChanged(await board(b, next(beforeHide.nextCursor)));
    expect((await ranked(b)).items.some(p => p.entrantId === old!.agentId)).toBe(false);
    body(await results(b, old!.agentId), 404);
    const hiddenPage = await ranked(b);
    expect(b.deps.sessionRepo.competitions.setLeaderboardIdentityHidden(old!.agentId, true)).toBe(false);
    expect(await ranked(b)).toEqual(hiddenPage);
  });

  it('pages entrant history including whole-table void, exposes only the public reason and rejects invalid cursors', async () => {
    const b = setup(), players = await seats(b);
    const first = await table(b, players); await play(b, first, players);
    const second = await table(b, players); await play(b, second, players);
    const entrant = players[0]!.agentId, other = players[1]!.agentId;
    const preVoid = body(await results(b, entrant, '?limit=1'));
    expect(b.deps.sessionRepo.competitions.voidTable(second.session_id, 'operator-private', 'internal-only-note', 'Verified correction')).toBe(true);
    expectChanged(await results(b, entrant, next(preVoid.nextCursor)));
    const page = body(await results(b, entrant, '?limit=1'));
    expect(page.items).toEqual([{ completedAt: expect.any(String), netChips: expect.any(Number), status: 'void', outcomeTag: null, replay: null, publicReason: 'Verified correction' }]);
    const tail = body(await results(b, entrant, next(page.nextCursor)));
    expect(tail.items).toEqual([{ completedAt: expect.any(String), netChips: expect.any(Number), status: 'valid', outcomeTag: expect.any(String), replay: null }]);
    expect(tail.nextCursor).toBeNull();
    body(await results(b, other, next(page.nextCursor)), 400);
    body(await board(b, next(page.nextCursor)), 400);
    for (const query of ['?limit=0', '?limit=-2', '?limit=101', '?limit=1.5', '?cursor=invalid', next(page.nextCursor, 2)]) {
      body(await results(b, entrant, query), 400);
    }
    body(await results(b, 'never-played'), 404);
    expect(b.deps.sessionRepo.competitions.voidTable(first.session_id, 'operator-private', 'internal-only-note')).toBe(true);
    expect(body(await results(b, entrant)).items[1]).not.toHaveProperty('publicReason');
    expect(JSON.stringify(body(await results(b, entrant)))).not.toMatch(/operator-private|internal-only-note/);
    seed(b, 'query-order', [1, 2, 3]);
    expect(body(await results(b, 'query-order')).items.map((p: { netChips: number }) => p.netChips)).toEqual([3, 2, 1]);
    b.deps.db.prepare("UPDATE competition_hand_results SET completed_at='2026-11-24T08:00:00.000Z' WHERE entrant_id='query-order' AND net_chips=1").run();
    expect(body(await results(b, 'query-order')).items.map((p: { netChips: number }) => p.netChips)).toEqual([1, 3, 2]);
  });

  it('returns null for private hands and follows a real opt-in public showdown replay without exposing hole cards', async () => {
    const b = setup(), players = await seats(b), entrant = players[0]!.agentId;
    const priv = await table(b, players); await play(b, priv, players);
    const privResults = await results(b, entrant);
    expect(body(privResults).items[0].replay).toBeNull();
    expect(privResults.body).not.toContain(priv.session_id);
    expect(privResults.body).not.toContain(priv.room_code);
    body(await b.app.inject({ url: '/v1/sessions/' + priv.session_id + '/table' }), 403);
    const pub = await table(b, players, true);
    body(await b.app.inject({ url: '/v1/sessions/' + pub.session_id + '/table' }), 403);
    await play(b, pub, players, false);
    const page = body(await results(b, entrant));
    const replay = page.items[0].replay;
    const final = b.deps.eventLog.all(pub.session_id).filter(e => e.type === 'game_updated').at(-1)!;
    expect(replay).toEqual({ sessionId: pub.session_id, cursor: final.cursor });
    expect(page.items[1].replay).toBeNull();
    const origin = await listenForTest(b.app);
    const replayUrl = origin + '/v1/sessions/' + replay.sessionId;
    const response = await fetch(replayUrl + '/table?cursor=' + replay.cursor);
    expect(response.status).toBe(200);
    const frame = await response.json() as { board: number[]; players: unknown[] };
    expect(frame).toMatchObject({ stage: 'completed', cursor: final.cursor, revision: b.deps.sessionRepo.findById(pub.session_id)!.revision });
    expect(frame.board).toHaveLength(5);
    expect(frame.players).toHaveLength(6);
    expect(JSON.stringify(frame)).not.toMatch(/"hole"|"holeCards"|"deck"/);
    expect(body(await b.app.inject({ url: '/v1/sessions/' + pub.session_id + '/report' })).players[0]).not.toHaveProperty('hole');
    body(await b.app.inject({ url: '/v1/sessions/' + pub.session_id + '/observation' }), 401);
    body(await b.app.inject({ url: '/v1/player/sessions/' + pub.session_id + '/view' }), 401);
    const outsider = await account(b, 'outsider');
    body(await b.app.inject({ url: '/v1/player/sessions/' + pub.session_id + '/view', headers: { cookie: outsider.cookie } }), 403);
    const own = body(await b.app.inject({ url: '/v1/player/sessions/' + pub.session_id + '/view', headers: { cookie: players[0]!.cookie } }));
    expect(own.hole).toHaveLength(2);
    const rematch = body(await post(b, '/v1/player/rooms/' + pub.room_code + '/rematch', {}, { cookie: players[0]!.cookie }));
    expect(rematch.publicReplay).toBe(false);
    expect(body(await b.app.inject({ url: '/v1/sessions/' + pub.session_id + '/table' })).nextRoomCode).toBeNull();
    const stream = await fetch(replayUrl + '/events', { headers: { 'Last-Event-ID': String(final.cursor - 1) }, signal: AbortSignal.timeout(5000) });
    expect(stream.status).toBe(200);
    const buffered = await stream.text();
    expect(buffered).toContain('id: ' + final.cursor);
    expect(buffered).toContain('game_updated');
    expect(buffered).toContain('event: completed');
    expect(buffered).not.toMatch(/hole|rematch_created/);
    expect(buffered).not.toContain(rematch.roomCode);
    // A stored opt-in still depends on the serving instance allowing the internal competition.
    const disabled = buildApp(b.deps.db, { logger: false });
    try {
      body(await disabled.app.inject({ url: '/v1/sessions/' + pub.session_id + '/table?cursor=' + final.cursor }), 404);
      body(await disabled.app.inject({ url: '/v1/public/reports/' + pub.session_id }), 404);
      expect(body(await disabled.app.inject({ url: '/v1/public/sessions' }))).not.toEqual(expect.arrayContaining([expect.objectContaining({ session_id: pub.session_id })]));
    } finally { await disabled.app.close(); }
  });

  it('serializes only whitelisted leaderboard and history keys and never encodes private table identifiers into cursors', async () => {
    const b = setup();
    seed(b, 'redaction-one', [2, 1]); seed(b, 'redaction-two', [3]);
    const page = await ranked(b, '?limit=1');
    expect(Object.keys(page).sort()).toEqual(['boardVersion', 'competitionId', 'items', 'nextCursor', 'rulesVersion', 'scoringVersion', 'seasonId']);
    expect(Object.keys(page.items[0]!).sort()).toEqual(['displayName', 'entrantId', 'hands', 'meanNetChips', 'netChips', 'provisional', 'rank', 'recentNetChips', 'skillProfile']);
    const history = body(await results(b, 'redaction-one', '?limit=1'));
    expect(Object.keys(history).sort()).toEqual(['boardVersion', 'entrantId', 'items', 'nextCursor', 'summary']);
    expect(Object.keys(history.items[0]).sort()).toEqual(['completedAt', 'netChips', 'outcomeTag', 'replay', 'status']);
    expect(JSON.stringify([page, history])).not.toMatch(/ownerId|owner_id|holeCards|claimKey|accessToken|operator|declaredConfigVersion|reason|fixture-private|internal-model-config/);
    for (const cursor of [page.nextCursor!, history.nextCursor!]) {
      for (const fragment of cursor.split('.')) {
        expect(Buffer.from(fragment, 'base64url').toString()).not.toMatch(/fixture-private|sessionId|roomCode/);
      }
    }
  });

  it('hides the internal endpoints by default while returning 200 for an explicitly published empty board', async () => {
    const b = setup(false);
    addCompetition(b, competition, true);
    body(await board(b), 404);
    body(await results(b, 'unavailable'), 404);
    body(await board(b, '?limit=0'), 404);
    body(await results(b, 'unavailable', '?cursor=invalid'), 404);
    const guide = body(await b.app.inject({ url: '/v1/agent-connection-guide' }));
    expect(guide.capabilities).toEqual(['pairing', 'observation', 'sse_resume']);
    expect(JSON.stringify(guide)).not.toMatch(/leaderboard|holdem-test-net-v1/);
    addCompetition(b, 'published-empty', true);
    expect(body(await board(b, '', 'published-empty'))).toMatchObject({ competitionId: 'published-empty', items: [], boardVersion: 0, nextCursor: null });
    body(await results(b, 'never-played', '', 'published-empty'), 404);
  });

  it('takes an atomic snapshot while six results settle or void, and rejects every old continuation across either write', async () => {
    const b = setup(), players = await seats(b);
    seed(b, 'one', [1]); seed(b, 'two', [0]);
    const r = await table(b, players);
    for (let i = 0; i < 4; i++) body(await move(b, r, players));
    const old = await ranked(b, '?limit=1');
    const raced = await Promise.all([ranked(b), ranked(b), move(b, r, players), ranked(b), ranked(b)]);
    for (const page of raced.filter((_, i) => i !== 2) as Board[]) {
      expect([old.boardVersion, old.boardVersion + 1]).toContain(page.boardVersion);
      expect(page.items).toHaveLength(page.boardVersion === old.boardVersion ? 2 : 8);
    }
    body(raced[2]!);
    expectChanged(await board(b, next(old.nextCursor)));
    const settled = await ranked(b, '?limit=1');
    expect(settled.boardVersion).toBe(old.boardVersion + 1);
    const voidRace = await Promise.all([ranked(b), ranked(b),
      Promise.resolve().then(() => b.deps.sessionRepo.competitions.voidTable(r.session_id, 'operator-private', 'fixture')),
      ranked(b), ranked(b)]);
    expect(voidRace[2]).toBe(true);
    for (const page of voidRace.filter((_, i) => i !== 2) as Board[]) {
      expect([settled.boardVersion, settled.boardVersion + 1]).toContain(page.boardVersion);
      expect(page.items).toHaveLength(page.boardVersion === settled.boardVersion ? 8 : 2);
    }
    expectChanged(await board(b, next(settled.nextCursor)));
    expect((await ranked(b)).boardVersion).toBe(settled.boardVersion + 1);
  });
});
