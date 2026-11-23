import { listenForTest } from './http-listener.js';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getInMemoryDb, pairingCredential } from '@fieldtrip/infrastructure';
import type { AgentConnectionView, PlayerProfile, SeatView } from '@fieldtrip/protocol';
import { buildApp } from '../apps/server/src/app.js';
import { runTableGameCycle } from '../apps/server/src/workers/table-game-runner.js';

type Built = ReturnType<typeof buildApp>;
async function owner(b: Built) {
  const response = await b.app.inject({ method: 'POST', url: '/v1/player/profile', payload: {} });
  return { cookie: String(response.headers['set-cookie']).split(';')[0]!, profile: response.json<PlayerProfile>() };
}
async function invite(b: Built, cookie: string) {
  const response = await b.app.inject({ method: 'POST', url: '/v1/player/connection/invitations', headers: { cookie } });
  expect(response.statusCode).toBe(200); return response.json<{ id: string; inviteCode: string; expiresAt: string }>();
}
async function claim(b: Built, code: string, claimKey = randomUUID(), name = '薄荷') {
  const response = await b.app.inject({ method: 'POST', url: '/v1/agent-pairings/claim', payload: { invite_code: code, claim_key: claimKey, display_name: name, runtime: '通用 HTTP 测试' } });
  expect(response.statusCode).toBe(200); expect(response.body).not.toMatch(/accessToken|credential_hash|claim_key/);
  return { ...response.json<{ pairingId: string; agentId: string; verificationCode: string }>(), claimKey };
}
async function approve(b: Built, cookie: string, id: string) {
  const response = await b.app.inject({ method: 'POST', url: '/v1/player/connection/decision', headers: { cookie }, payload: { pairing_id: id, approve: true } });
  expect(response.statusCode).toBe(200); expect(response.body).not.toMatch(/credential_hash|claim_hash|accessToken/);
}
async function poll(b: Built, id: string, key: string) {
  return b.app.inject({ method: 'POST', url: `/v1/agent-pairings/${id}/status`, headers: { authorization: 'Bearer ' + key }, payload: {} });
}
async function checked(b: Built, token: string) {
  const headers = { authorization: 'Bearer ' + token };
  const challenge = await b.app.inject({ url: '/v1/agents/me/connection/check', headers });
  expect(challenge.statusCode).toBe(200);
  const response = await b.app.inject({ method: 'POST', url: '/v1/agents/me/connection/check', headers, payload: challenge.json() });
  expect(response.statusCode).toBe(200); expect(response.json()).toMatchObject({ apiCheck: 'passed', continuousResponse: 'unverified' });
}
async function close(b: Built) { await b.app.close(); b.deps.db.close(); }

describe('universal personal Agent pairing', () => {
  it('requires login for the private Agent homepage, with only the current binding games', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const a = await owner(b), stranger = await owner(b);
      const home = (cookie: string) => b.app.inject({ url: '/v1/player/agent-home', headers: { cookie } });
      expect((await home(a.cookie)).statusCode).toBe(401);
      const registration=await b.app.inject({method:'POST',url:'/v1/player/account/register',headers:{cookie:a.cookie},payload:{username:'home_owner',password:'a-test-password-123',display_name:'主页号主'}});
      expect(registration.statusCode).toBe(200);a.cookie=String(registration.headers['set-cookie']).split(';')[0]!;
      expect((await home(a.cookie)).json()).toMatchObject({owner:{registered:true},binding:null,completedGames:0,history:[],current:null});
      const invitation = await invite(b, a.cookie), claimant = await claim(b, invitation.inviteCode);
      await approve(b, a.cookie, invitation.id);
      const token = (await poll(b, invitation.id, claimant.claimKey)).json().accessToken;
      await checked(b, token);
      const response = await b.app.inject({ method: 'POST', url: '/v1/player/sessions', headers: { cookie: a.cookie }, payload: { kind: 'texas-holdem' } });
      const room = response.json();
      const waiting = await home(a.cookie);
      expect(waiting.headers['cache-control']).toBe('no-store');
      expect(waiting.json()).toMatchObject({ binding: { agentId: claimant.agentId, agentName: '薄荷' }, current: { id: room.session_id, status: 'waiting' }, completedGames: 0 });
      expect(waiting.body).not.toMatch(/credential_hash|claim_hash|accessToken|verificationCode|hole|deck|seed/);
      expect((await home(stranger.cookie)).body).not.toContain(claimant.agentId);
      // The projection must count completed history, not cancelled/waiting rooms or other owners.
      b.deps.db.prepare("UPDATE sessions SET status='completed' WHERE id=?").run(room.session_id);
      const completed = (await home(a.cookie)).json();
      expect(completed).toMatchObject({ current: null, completedGames: 1, history: [{ id: room.session_id, kind: 'texas-holdem' }] });
      await b.app.inject({ method: 'DELETE', url: '/v1/player/connection', headers: { cookie: a.cookie } });
      expect((await home(a.cookie)).json()).toMatchObject({ binding: null, completedGames: 0, history: [] });
      expect((await b.app.inject({ url: '/v1/player/agent-home' })).statusCode).toBe(401);
      expect((await b.app.inject({ url: '/v1/player/agent-home', headers: { cookie: a.cookie, origin: 'https://foreign.example' } })).statusCode).toBe(403);
    } finally { await close(b); }
  });
  it('requires the exact owner approval, keeps secrets out of owner views, and retries without creating extra identities', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const a = await owner(b), stranger = await owner(b), invitation = await invite(b, a.cookie), claimant = await claim(b, invitation.inviteCode);
      const retried = await claim(b, invitation.inviteCode, claimant.claimKey); expect(retried.agentId).toBe(claimant.agentId);
      expect((await poll(b, invitation.id, randomUUID())).statusCode).toBe(401);
      const pending = await poll(b, invitation.id, claimant.claimKey); expect(pending.json()).toMatchObject({ status: 'claimed' }); expect(pending.body).not.toContain('accessToken');
      expect((await b.app.inject({ url: '/v1/agents/me/connection', headers: { authorization: 'Bearer ' + pairingCredential(invitation.id, claimant.claimKey) } })).statusCode).toBe(401);
      expect((await b.app.inject({ method: 'POST', url: '/v1/player/connection/decision', headers: { cookie: stranger.cookie }, payload: { pairing_id: invitation.id, approve: true } })).statusCode).toBe(401);
      const publicView = await b.app.inject({ url: '/v1/player/connection', headers: { cookie: a.cookie } });
      expect(publicView.json<AgentConnectionView>().pairing?.verificationCode).toBe(claimant.verificationCode);
      expect(publicView.body).not.toMatch(/inviteCode|claim_hash|credential_hash|accessToken/);
      await approve(b, a.cookie, invitation.id); await approve(b, a.cookie, invitation.id);
      const approved = await poll(b, invitation.id, claimant.claimKey); expect(approved.json()).toMatchObject({ status: 'approved' });
      expect((await poll(b, invitation.id, claimant.claimKey)).json().accessToken).toBe(approved.json().accessToken);
      const profile = await b.app.inject({ url: '/v1/player/profile', headers: { cookie: a.cookie } });
      expect(profile.json()).toMatchObject({ mode: 'external', agentId: claimant.agentId, agentName: '薄荷' });
      await checked(b, approved.json().accessToken);
    } finally { await close(b); }
  });

  it('rejects expired, replaced, rejected and already-claimed invitations', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const a = await owner(b), old = await invite(b, a.cookie), current = await invite(b, a.cookie);
      const payload = (code: string) => ({ invite_code: code, claim_key: randomUUID(), display_name: '猫', runtime: '测试' });
      expect((await b.app.inject({ method: 'POST', url: '/v1/agent-pairings/claim', payload: payload(old.inviteCode) })).statusCode).toBe(409);
      const claimant = await claim(b, current.inviteCode);
      expect((await b.app.inject({ method: 'POST', url: '/v1/agent-pairings/claim', payload: payload(current.inviteCode) })).statusCode).toBe(409);
      await b.app.inject({ method: 'POST', url: '/v1/player/connection/decision', headers: { cookie: a.cookie }, payload: { pairing_id: current.id, approve: false } });
      expect((await poll(b, current.id, claimant.claimKey)).json()).toMatchObject({ status: 'rejected' });
      const expired = await invite(b, a.cookie); b.deps.db.prepare("UPDATE agent_pairings SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?").run(expired.id);
      expect((await b.app.inject({ method: 'POST', url: '/v1/agent-pairings/claim', payload: payload(expired.inviteCode) })).statusCode).toBe(409);
      expect((await b.app.inject({ url: '/v1/player/connection', headers: { cookie: a.cookie } })).json<AgentConnectionView>().pairing?.status).toBe('expired');
      expect((await b.app.inject({ method: 'POST', url: '/v1/player/connection/invitations', headers: { cookie: a.cookie, 'sec-fetch-site': 'cross-site' } })).statusCode).toBe(401);
      expect((await b.app.inject({ url: '/v1/player/connection', headers: { cookie: a.cookie, origin: 'http://127.0.0.1:9999', 'sec-fetch-site': 'same-site' } })).statusCode).toBe(403);
    } finally { await close(b); }
  });

  it('requires a fresh check, starts a real external seat, and revokes actions and private views on disconnect', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const a = await owner(b), stranger = await owner(b), invitation = await invite(b, a.cookie), claimant = await claim(b, invitation.inviteCode);
      await approve(b, a.cookie, invitation.id);
      const token = (await poll(b, invitation.id, claimant.claimKey)).json<{ accessToken: string }>().accessToken, headers = { authorization: 'Bearer ' + token };
      expect((await b.app.inject({ method: 'POST', url: '/v1/player/sessions', headers: { cookie: a.cookie }, payload: { kind: 'texas-holdem' } })).statusCode).toBe(409);
      const challenge = (await b.app.inject({ url: '/v1/agents/me/connection/check', headers })).json();
      expect((await b.app.inject({ method: 'POST', url: '/v1/agents/me/connection/check', headers, payload: { ...challenge, nonce: 'wrong' } })).statusCode).toBe(409);
      b.deps.db.prepare("UPDATE agent_connections SET challenge_deadline = '2000-01-01T00:00:00.000Z' WHERE agent_id = ?").run(claimant.agentId);
      expect((await b.app.inject({ method: 'POST', url: '/v1/agents/me/connection/check', headers, payload: challenge })).statusCode).toBe(409);
      await checked(b, token);
      const roomResponse = await b.app.inject({ method: 'POST', url: '/v1/player/sessions', headers: { cookie: a.cookie }, payload: { kind: 'texas-holdem' } });
      expect(roomResponse.statusCode).toBe(200); const room = roomResponse.json<{ session_id: string }>();
      expect(b.deps.sessionRepo.getParticipants(room.session_id).find(p => p.agent_id === claimant.agentId)?.role).toBe('player');
      const discovered = await b.app.inject({ url: '/v1/agents/me/connection', headers }); expect(discovered.json().session.id).toBe(room.session_id);
      await b.app.inject({ url: `/v1/sessions/${room.session_id}/observation`, headers });
      const code = roomResponse.json().room_code as string;
      expect((await b.app.inject({ method: 'POST', url: `/v1/player/rooms/${code}/fill`, headers: { cookie: a.cookie }, payload: {} })).statusCode).toBe(200);
      expect((await b.app.inject({ method: 'POST', url: `/v1/player/rooms/${code}/start`, headers: { cookie: a.cookie }, payload: {} })).statusCode).toBe(200);
      const url = `/v1/player/sessions/${room.session_id}/view`;
      const view = await b.app.inject({ url, headers: { cookie: a.cookie } }); expect(view.statusCode).toBe(200); expect(view.json<SeatView>().hole).toHaveLength(2);
      expect((await b.app.inject({ url, headers: { cookie: stranger.cookie } })).statusCode).toBe(403);
      for (let i = 0; i < 8; i++) runTableGameCycle(b.deps);
      expect(b.deps.eventLog.all(room.session_id).every(e => !e.event_json.includes(claimant.agentId) || !e.event_json.includes('"timeout":true'))).toBe(true);
      const removed = await b.app.inject({ method: 'DELETE', url: '/v1/player/connection', headers: { cookie: a.cookie, 'content-type': 'application/json' }, payload: {} });
      expect(removed.statusCode).toBe(200);
      expect((await b.app.inject({ url: '/v1/agents/me/connection', headers })).statusCode).toBe(401);
      expect((await b.app.inject({ url: `/v1/sessions/${room.session_id}/observation`, headers })).statusCode).toBe(401);
      expect((await b.app.inject({ method: 'POST', url: `/v1/sessions/${room.session_id}/actions`, headers,
        payload: { expected_revision: 0, idempotency_key: randomUUID(), intent: { type: 'fold' } } })).statusCode).toBe(401);
      expect((await b.app.inject({ url, headers: { cookie: a.cookie } })).statusCode).toBe(403);
      expect((await poll(b, invitation.id, claimant.claimKey)).json()).toMatchObject({ status: 'revoked' });
      expect((await b.app.inject({ url: '/v1/player/profile', headers: { cookie: a.cookie } })).json<PlayerProfile>().mode).toBe('demo');
    } finally { await close(b); }
  });

  it('two paired owners share an external room while each private projection stays with its own seat', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const a = await owner(b), c = await owner(b);
      const ia = await invite(b, a.cookie), ic = await invite(b, c.cookie);
      const ca = await claim(b, ia.inviteCode, randomUUID(), '甲'), cc = await claim(b, ic.inviteCode, randomUUID(), '乙');
      await approve(b, a.cookie, ia.id); await approve(b, c.cookie, ic.id);
      const ah = { authorization: 'Bearer ' + (await poll(b, ia.id, ca.claimKey)).json().accessToken };
      const ch = { authorization: 'Bearer ' + (await poll(b, ic.id, cc.claimKey)).json().accessToken };
      const created = await b.app.inject({ method: 'POST', url: '/v1/sessions', headers: ah,
        payload: { scene: 'texas-holdem', visibility: 'public', host_agent_id: ca.agentId, reserve_agent_seats: 1 } });
      expect(created.statusCode).toBe(201); const room = created.json();
      expect((await b.app.inject({ method: 'POST', url: `/v1/sessions/room/${room.room_code}/join`, headers: ch, payload: { agent_id: cc.agentId } })).statusCode).toBe(200);
      const url = `/v1/player/sessions/${room.session_id}/view`;
      const av = (await b.app.inject({ url, headers: { cookie: a.cookie } })).json<SeatView>();
      const cv = (await b.app.inject({ url, headers: { cookie: c.cookie } })).json<SeatView>();
      expect(av.agentId).toBe(ca.agentId); expect(cv.agentId).toBe(cc.agentId);
      expect(av.hole).toHaveLength(2); expect(cv.hole).toHaveLength(2); expect(av.hole).not.toEqual(cv.hole);
      const attempted = (await b.app.inject({ url: url + '?agent_id=' + cc.agentId, headers: { cookie: a.cookie } })).json<SeatView>();
      expect(attempted.agentId).toBe(ca.agentId); expect(attempted.hole).toEqual(av.hole);
      const publicView = await b.app.inject({ url: `/v1/sessions/${room.session_id}/table` });
      expect(publicView.json().players.every((p: { hole?: unknown }) => !p.hole)).toBe(true);
    } finally { await close(b); }
  });

  it('CLI completes graphical pairing, stores credentials privately, discovers the web room and clears revoked authorization', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false }), exec = promisify(execFile), root = resolve('.data');
    await mkdir(root, { recursive: true }); const directory = await mkdtemp(join(root, 'pairing-cli-test-')), configPath = join(directory, 'agent.json');
    try {
      const address = await listenForTest(b.app), a = await owner(b), invitation = await invite(b, a.cookie);
      const cli = async (...args: string[]) => JSON.parse((await exec(process.execPath, ['--import', 'tsx', resolve('apps/agent-cli/src/main.ts'), ...args, '--config', configPath])).stdout) as Record<string, unknown>;
      const claimant = await cli('pair', '--code', invitation.inviteCode, '--name', 'CLI 个人 Agent', '--runtime', '测试宿主', '--server', address);
      expect(claimant.status).toBe('claimed'); expect(claimant).not.toHaveProperty('accessToken'); expect(claimant).not.toHaveProperty('claimKey');
      expect((await cli('pair-status')).status).toBe('claimed');
      await approve(b, a.cookie, String(claimant.pairingId));
      const accepted = await cli('pair-status'); expect(accepted.status).toBe('approved'); expect(accepted).not.toHaveProperty('accessToken');
      const config = JSON.parse(await readFile(configPath, 'utf8')) as { accessToken: string }; expect(config.accessToken).toMatch(/^pagt_/);
      expect((await cli('connection-check')).apiCheck).toBe('passed');
      const room = await b.app.inject({ method: 'POST', url: '/v1/player/sessions', headers: { cookie: a.cookie }, payload: { kind: 'texas-holdem' } });
      expect((await cli('attach')).sessionId).toBe(room.json().session_id);
      await b.app.inject({ method: 'DELETE', url: '/v1/player/connection', headers: { cookie: a.cookie } });
      expect((await cli('pair-status')).status).toBe('revoked'); expect(JSON.parse(await readFile(configPath, 'utf8')).accessToken).toBe('');
    } finally {
      await close(b);
      if (!resolve(directory).startsWith(root + sep)) throw new Error('Unsafe test cleanup path');
      await rm(directory, { recursive: true, force: true });
    }
  }, 30_000);
});
