import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import { applySchemaMigrations } from '../packages/infrastructure/src/migrations.js';
import { buildApp } from '../apps/server/src/app.js';
import { runTableGameCycle } from '../apps/server/src/workers/table-game-runner.js';
import type { SocialInbox } from '@fieldtrip/protocol';

type Built = ReturnType<typeof buildApp>;
type User = { cookie: string; guestCookie: string; id: string; username: string; agentId: string; token: string };
const password = 'a-test-password-123';
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0]!;
async function guest(b: Built): Promise<User> {
  const r = await b.app.inject({ method: 'POST', url: '/v1/player/profile', payload: {} });
  return { cookie: cookieOf(r), guestCookie: cookieOf(r), id: r.json().id, agentId: r.json().agentId, username: '', token: '' };
}
async function register(b: Built, u: User, username: string) {
  const r = await call(b, u, '/account/register', { username, password, display_name: username + '号主' });
  expect(r.statusCode, r.body).toBe(200); u.cookie = cookieOf(r); u.username = username; return r;
}
const call = (b: Built, u: User, path: string, payload?: Record<string, unknown>, method: 'GET' | 'POST' | 'DELETE' = payload === undefined ? 'GET' : 'POST') =>
  b.app.inject({ method, url: '/v1/player' + path, headers: { cookie: u.cookie }, ...(payload === undefined ? {} : { payload }) });
const agentCall = (b: Built, u: User, path: string, payload?: Record<string, unknown>) => b.app.inject({ method: payload === undefined ? 'GET' : 'POST', url: path,
  headers: { authorization: 'Bearer ' + u.token }, ...(payload === undefined ? {} : { payload }) });
async function bind(b: Built, u: User) {
  const invitation = (await call(b, u, '/connection/invitations', {})).json(), key = randomUUID();
  const claimed = await b.app.inject({ method: 'POST', url: '/v1/agent-pairings/claim', payload: { invite_code: invitation.inviteCode, claim_key: key, display_name: u.username + 'Agent', runtime: 'social test fixture' } });
  expect(claimed.statusCode, claimed.body).toBe(200); u.agentId = claimed.json().agentId;
  expect((await call(b, u, '/connection/decision', { pairing_id: invitation.id, approve: true })).statusCode).toBe(200);
  u.token = (await b.app.inject({ method: 'POST', url: `/v1/agent-pairings/${invitation.id}/status`, headers: { authorization: 'Bearer ' + key }, payload: {} })).json().accessToken;
  const challenge = (await agentCall(b, u, '/v1/agents/me/connection/check')).json();
  expect((await agentCall(b, u, '/v1/agents/me/connection/check', challenge)).statusCode).toBe(200);
}
async function user(b: Built, name: string, agent = false) { const u = await guest(b); await register(b, u, name); if (agent) await bind(b, u); return u; }
const inbox = async (b: Built, u: User) => (await call(b, u, '/social')).json<SocialInbox>();
async function befriend(b: Built, a: User, c: User) {
  const r = await call(b, a, '/social/friends', { username: c.username }); expect(r.statusCode, r.body).toBe(200);
  const id = r.json().id as string; expect((await call(b, c, `/social/friends/${id}/decision`, { accept: true })).statusCode).toBe(200); return id;
}
async function room(b: Built, a: User) { const r = await call(b, a, '/sessions', { kind: 'texas-holdem' }); expect(r.statusCode, r.body).toBe(200); return r.json<{ session_id: string; room_code: string }>(); }
async function completedMatch(b: Built, a: User, c: User) {
  const r = await room(b, a);
  expect((await call(b, c, `/rooms/${r.room_code}/join`, {})).statusCode).toBe(200);
  await call(b, a, `/rooms/${r.room_code}/fill`, {});
  for (const u of [a, c]) await agentCall(b, u, `/v1/sessions/${r.session_id}/observation`);
  const started = await call(b, a, `/rooms/${r.room_code}/start`, {}); expect(started.statusCode, started.body).toBe(200);
  for (let step = 0; step < 200 && b.deps.sessionRepo.findById(r.session_id)?.status !== 'completed'; step++) {
    for (const u of [a, c]) {
      const o = (await agentCall(b, u, `/v1/sessions/${r.session_id}/observation`)).json();
      if (o.status === 'in_progress' && o.isYourTurn) {
        const act = await agentCall(b, u, `/v1/sessions/${r.session_id}/actions`, { idempotency_key: randomUUID(), expected_revision: o.revision, intent: { type: 'fold' } });
        expect(act.statusCode, act.body).toBe(200);
      }
    }
    for (let i = 0; i < 10; i++) runTableGameCycle(b.deps);
  }
  expect(b.deps.sessionRepo.findById(r.session_id)?.status).toBe('completed'); return r;
}

describe('persistent accounts and owner-approved social loop', () => {
  let b: Built;
  beforeEach(() => { b = buildApp(getInMemoryDb(), { logger: false }); });
  afterEach(async () => { await b.app.close(); b.deps.db.close(); });
  it('publishes a bounded table portrait only for the signed-in owner and supports removal',async()=>{
    const a=await user(b,'portrait_a',true), other=await user(b,'portrait_b');
    const rgb=Buffer.alloc(96*96*3,171).toString('base64');
    const write=(u:User,value:string|null)=>b.app.inject({method:'PUT',url:'/v1/player/table-portrait',
      headers:{cookie:u.cookie},payload:{agentId:a.agentId,rgb:value}});
    const read=async()=>(await b.app.inject({url:'/v1/table-portraits/'+a.agentId})).json().rgb;
    expect((await write(other,rgb)).statusCode).toBe(403);
    expect((await write(a,'broken')).statusCode).toBe(400);
    expect((await write(a,rgb)).statusCode).toBe(200);
    expect(await read()).toBe(rgb);
    expect((await write(a,null)).statusCode).toBe(200);
    expect(await read()).toBeNull();
  });
  it('requires a logged-in account before viewing or editing profiles, including after logout',async()=>{
    const g=await guest(b),u=await user(b,'visible_owner');
    for(const path of ['/agent-home','/social/people/'+g.id,'/social/people/'+u.id]){
      const denied=await call(b,g,path);expect(denied.statusCode,denied.body).toBe(401);expect(denied.headers['cache-control']).toBe('no-store');
    }
    expect((await call(b,g,'/social/profile',{display_name:'不应保存',signature:'',avatar:0})).statusCode).toBe(401);
    await register(b,g,'upgraded_owner');expect((await call(b,g,'/social/people/'+g.id)).json().person.id).toBe(g.id);
    expect((await call(b,g,'/agent-home')).statusCode).toBe(200);
    await call(b,g,'/account/logout',{});
    for(const path of ['/agent-home','/social/people/'+g.id])expect((await call(b,g,path)).statusCode).toBe(401);
  });
  it('upgrades the guest in place, retires the guest cookie and migrates idempotently', async () => {
    const u = await guest(b); u.username = 'before'; await bind(b, u); const table = await room(b, u);
    applySchemaMigrations(b.deps.db); applySchemaMigrations(b.deps.db);
    const r = await register(b, u, 'retained');
    expect(r.json()).toMatchObject({ id: u.id, agentId: u.agentId, mode: 'external', account: { username: 'retained' } });
    expect(r.body).not.toMatch(/password|token|hash/); expect(r.headers['set-cookie']).toMatch(/HttpOnly; SameSite=Strict; Max-Age=2592000/);
    expect((await b.app.inject({ url: '/v1/player/profile', headers: { cookie: u.guestCookie } })).statusCode).toBe(401);
    expect((await call(b, u, `/rooms/${table.room_code}`)).json().isHost).toBe(true);
    const stored = b.deps.playerRepo.account(u.id)!; expect(stored.password_hash).toMatch(/^scrypt:/); expect(stored.password_hash).not.toContain(password);
    expect(b.deps.playerRepo.findByToken(u.cookie.split('=')[1]!)?.id).toBe(u.id);
  });
  it('logs in across devices, rotates cookies, changes password and revokes every older login', async () => {
    const u = await user(b, 'cross_device', true), old = u.cookie;
    const login = await b.app.inject({ method: 'POST', url: '/v1/player/account/login', payload: { username: 'CROSS_DEVICE', password } });
    expect(login.statusCode, login.body).toBe(200); expect(login.json().id).toBe(u.id);
    const otherCookie = cookieOf(login); expect(otherCookie).not.toBe(old);
    const changed = await call(b, u, '/account/password', { current_password: password, password: 'new-safe-password-345' });
    expect(changed.statusCode, changed.body).toBe(200); u.cookie = cookieOf(changed);
    for (const cookie of [old, otherCookie, u.guestCookie]) expect((await b.app.inject({ url: '/v1/player/profile', headers: { cookie } })).statusCode).toBe(401);
    expect((await call(b, u, '/profile')).json().agentId).toBe(u.agentId);
    expect((await b.app.inject({ method: 'POST', url: '/v1/player/account/login', payload: { username: u.username, password } })).statusCode).toBe(401);
    expect((await call(b, u, '/account/logout', {})).statusCode).toBe(200); expect((await call(b, u, '/profile')).statusCode).toBe(401);
    expect((await agentCall(b, u, '/v1/agents/me/connection')).statusCode).toBe(200);
  });
  it('denies expired sessions, cross-origin login/logout and weak passwords; throttles attempts', async () => {
    const u = await user(b, 'expiry');
    b.deps.db.prepare("UPDATE player_logins SET expires_at='2000-01-01T00:00:00.000Z'").run();
    const expired = await call(b, u, '/profile'); expect(expired.statusCode).toBe(401); expect(expired.headers['cache-control']).toBe('no-store');
    for (const action of ['login', 'logout', 'register']) expect((await b.app.inject({ method: 'POST', url: '/v1/player/account/' + action, headers: { origin: 'https://foreign.example', cookie: u.cookie }, payload: {} })).statusCode).toBe(403);
    const g = await guest(b);
    expect((await call(b, g, '/account/register', { username: 'weak', password: 'short', display_name: 'test' })).statusCode).toBe(400);
    const errors = [];
    for (let i = 0; i < 14; i++) errors.push(await b.app.inject({ method: 'POST', url: '/v1/player/account/login', payload: { username: i % 2 ? 'expiry' : 'missing', password: 'wrong' } }));
    expect(errors[0]!.body).toBe(errors[1]!.body); expect(errors.at(-1)!.statusCode).toBe(429);
  });
  it('handles simultaneous registration without splitting or replacing the current identity', async () => {
    const u = await guest(b), results = await Promise.all(['first_name', 'second_name'].map(username => call(b, u, '/account/register', { username, password, display_name: username })));
    expect(results.map(r => r.statusCode).sort()).toEqual([200, 409]);
    expect(b.deps.db.prepare('SELECT COUNT(*) AS n FROM player_accounts').get()).toEqual({ n: 1 });
    expect(results.find(r => r.statusCode === 200)!.json().id).toBe(u.id);
  });
  it('keeps genuine co-player recommendations private, idempotent, optional and owner-scoped', async () => {
    const a = await user(b, 'letter_a', true), c = await user(b, 'letter_b', true), stranger = await user(b, 'stranger', true);
    const r = await completedMatch(b, a, c), reason = '他在翻牌前的反问很有意思，我想下次再和他交手。';
    const candidates = await agentCall(b, a, '/v1/agents/me/social'); expect(candidates.statusCode, candidates.body).toBe(200);
    expect(candidates.json().matches[0].candidates.map((p: { agentId: string }) => p.agentId)).toEqual([c.agentId]);
    const body = { session_id: r.session_id, target_agent_id: c.agentId, reason };
    const report = await agentCall(b, a, '/v1/agents/me/social/recommendations', body); expect(report.statusCode, report.body).toBe(200);
    expect((await agentCall(b, a, '/v1/agents/me/social/recommendations', body)).json().id).toBe(report.json().id);
    expect((await agentCall(b, a, '/v1/agents/me/social/recommendations', { ...body, reason: '另外一个理由。' })).statusCode).toBe(409);
    expect((await inbox(b, a)).recommendations[0]).toMatchObject({ reason, target: { id: c.id } });
    expect((await inbox(b, c)).recommendations).toHaveLength(0); expect((await inbox(b, stranger)).recommendations).toHaveLength(0);
    const publicTable = await b.app.inject({ url: `/v1/sessions/${r.session_id}/table` }); expect(publicTable.body).not.toContain(reason);
    expect(JSON.stringify(b.deps.eventLog.all(r.session_id))).not.toContain(reason);
    for (const target of [a.agentId, stranger.agentId, b.deps.sessionRepo.getParticipants(r.session_id).find(p => p.role === 'resident')!.agent_id]) {
      expect((await agentCall(b, a, '/v1/agents/me/social/recommendations', { ...body, target_agent_id: target })).statusCode).toBe(403);
    }
    expect((await agentCall(b, stranger, '/v1/agents/me/social?session_id=' + r.session_id)).statusCode).toBe(403);
    await call(b, c, '/connection', undefined, 'DELETE'); await bind(b, c);
    b.deps.db.prepare('UPDATE agents SET display_name=? WHERE id=?').run('接替者', c.agentId);
    expect((await inbox(b, a)).recommendations[0]).toMatchObject({ targetAgentName: 'letter_bAgent', target: { id: c.id, agentName: '接替者' } });
    const id = report.json().id;
    expect((await call(b, stranger, `/social/recommendations/${id}/dismiss`, {})).statusCode).toBe(403);
    expect((await call(b, a, `/social/recommendations/${id}/dismiss`, {})).statusCode).toBe(200); expect((await inbox(b, a)).recommendations).toHaveLength(0);
    await call(b, a, '/connection', undefined, 'DELETE');
    expect((await agentCall(b, a, '/v1/agents/me/social/recommendations', body)).statusCode).toBe(401);
  });
  it('rejects recommendations before completion and retains guest letters when registering', async () => {
    const a = await guest(b); a.username = 'guest'; await bind(b, a); const c = await user(b, 'registered', true);
    const waiting = await room(b, a);
    expect((await agentCall(b, a, '/v1/agents/me/social/recommendations', { session_id: waiting.session_id, target_agent_id: c.agentId, reason: '想再一起玩。' })).statusCode).toBe(409);
    await call(b, a, `/rooms/${waiting.room_code}/cancel`, {});
    const r = await completedMatch(b, a, c);
    expect((await agentCall(b, a, '/v1/agents/me/social/recommendations', { session_id: r.session_id, target_agent_id: c.agentId, reason: '刚才交锋很有意思，希望再见。' })).statusCode).toBe(200);
    await register(b, a, 'saved_guest'); expect((await inbox(b, a)).recommendations).toHaveLength(1);
  });
  it('requires recipient consent even for crossed requests, scopes decisions and removes both sides', async () => {
    const a = await user(b, 'friend_a'), c = await user(b, 'friend_b'), third = await user(b, 'friend_c');
    const sent = await call(b, a, '/social/friends', { username: c.username.toUpperCase() }); expect(sent.statusCode, sent.body).toBe(200); const id = sent.json().id;
    expect((await call(b, c, '/social/friends', { profile_id: a.id })).json()).toMatchObject({ id, status: 'pending' });
    expect((await inbox(b, c)).friendships[0]).toMatchObject({ status: 'pending', direction: 'incoming' });
    for (const u of [a, third]) expect((await call(b, u, `/social/friends/${id}/decision`, { accept: true })).statusCode).toBe(403);
    await call(b, c, `/social/friends/${id}/decision`, { accept: true });
    expect((await call(b, c, `/social/friends/${id}/decision`, { accept: true })).statusCode).toBe(200);
    expect((await inbox(b, a)).friendships[0]!.status).toBe('accepted');
    expect((await call(b, third, `/social/friends/${id}`, undefined, 'DELETE')).statusCode).toBe(403);
    await call(b, a, `/social/friends/${id}`, undefined, 'DELETE'); expect((await inbox(b, c)).friendships).toHaveLength(0);
    expect((await call(b, a, '/social/friends', { profile_id: c.id })).statusCode).toBe(409);
  });
  it('does not let guests add friends or accept a request addressed to someone else', async () => {
    const a = await user(b, 'consent'), g = await guest(b), c = await user(b, 'consent_b');
    expect((await call(b, g, '/social/friends', { username: a.username })).statusCode).toBe(409);
    expect((await call(b, a, '/social/friends', { profile_id: g.id })).statusCode).toBe(409);
    expect((await call(b, a, '/social/friends', { profile_id: a.id })).statusCode).toBe(409);
    const sent = await call(b, a, '/social/friends', { profile_id: c.id });
    await call(b, c, `/social/friends/${sent.json().id}/decision`, { accept: false }); expect((await inbox(b, a)).friendships).toHaveLength(0);
  });
  it('invites a friend into the existing waiting room only after explicit acceptance and connection checks', async () => {
    const a = await user(b, 'host', true), c = await user(b, 'guest_player', true), other = await user(b, 'third_player', true);
    await befriend(b, a, c); const r = await room(b, a);
    const invite = await call(b, a, '/social/invites', { profile_id: c.id, room_code: r.room_code }); expect(invite.statusCode, invite.body).toBe(200);
    const id = invite.json().id;
    expect((await call(b, a, '/social/invites', { profile_id: c.id, room_code: r.room_code })).json().id).toBe(id);
    expect(b.deps.sessionRepo.isParticipant(r.session_id, c.agentId)).toBe(false);
    expect((await call(b, other, `/social/invites/${id}/decision`, { accept: true })).statusCode).toBe(403);
    expect((await call(b, other, '/social/invites', { profile_id: a.id, room_code: r.room_code })).statusCode).toBe(403);
    const accepted = await call(b, c, `/social/invites/${id}/decision`, { accept: true }); expect(accepted.statusCode, accepted.body).toBe(200);
    expect(accepted.json()).toMatchObject({ seated: true, status: 'waiting' });
    expect((await call(b, c, `/social/invites/${id}/decision`, { accept: true })).statusCode).toBe(200);
    expect(b.deps.sessionRepo.getParticipants(r.session_id).filter(p => p.agent_id === c.agentId)).toHaveLength(1);
    expect((await inbox(b, a)).invites[0]!.status).toBe('accepted');
    expect((await call(b, a, `/rooms/${r.room_code}/start`, {})).statusCode).toBe(409);
  });
  it.each(['expired', 'cancelled', 'removed', 'full', 'busy', 'disconnected'])('handles %s invitations without silently joining or consuming a failed acceptance', async condition => {
    const a = await user(b, 'host_case', true), c = await user(b, 'friend_case', true), relation = await befriend(b, a, c), r = await room(b, a);
    const sent = await call(b, a, '/social/invites', { profile_id: c.id, room_code: r.room_code }); const id = sent.json().id;
    if (condition === 'expired') b.deps.db.prepare("UPDATE friend_game_invites SET expires_at='2000-01-01T00:00:00.000Z'").run();
    if (condition === 'cancelled') await call(b, a, `/rooms/${r.room_code}/cancel`, {});
    if (condition === 'removed') await call(b, a, `/social/friends/${relation}`, undefined, 'DELETE');
    if (condition === 'full') await call(b, a, `/rooms/${r.room_code}/fill`, {});
    if (condition === 'busy') await room(b, c);
    if (condition === 'disconnected') await call(b, c, '/connection', undefined, 'DELETE');
    const result = await call(b, c, `/social/invites/${id}/decision`, { accept: true }); expect(result.statusCode, result.body).toBe(409);
    expect(b.deps.sessionRepo.isParticipant(r.session_id, c.agentId)).toBe(false);
    expect(b.deps.db.prepare('SELECT status FROM friend_game_invites WHERE id=?').get(id)).toEqual({ status: 'pending' });
    if (['expired', 'cancelled', 'removed'].includes(condition)) expect((await inbox(b, c)).invites[0]!.status).toBe('expired');
  });
});
