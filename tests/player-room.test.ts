import { listenForTest } from './http-listener.js';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import { handleTimeouts, loadTableGame } from '@fieldtrip/application';
import type { PlayerRoom } from '@fieldtrip/protocol';
import { buildApp } from '../apps/server/src/app.js';
import { AgentClient } from '../apps/agent-cli/src/client.js';
import { runTableGameCycle } from '../apps/server/src/workers/table-game-runner.js';

type Built = ReturnType<typeof buildApp>;
async function owner(b: Built, name?: string) {
  const res = await b.app.inject({ method: 'POST', url: '/v1/player/profile', payload: {} });
  const cookie = String(res.headers['set-cookie']).split(';')[0]!;
  if (!name) return { cookie, agentId: res.json().agentId as string, token: '' };
  const invitation = (await b.app.inject({ method: 'POST', url: '/v1/player/connection/invitations', headers: { cookie }, payload: {} })).json();
  const key = randomUUID();
  const claim = (await b.app.inject({ method: 'POST', url: '/v1/agent-pairings/claim',
    payload: { invite_code: invitation.inviteCode, claim_key: key, display_name: name, runtime: 'room-test' } })).json();
  await b.app.inject({ method: 'POST', url: '/v1/player/connection/decision', headers: { cookie }, payload: { pairing_id: claim.pairingId, approve: true } });
  const token = (await b.app.inject({ method: 'POST', url: '/v1/agent-pairings/' + claim.pairingId + '/status',
    headers: { authorization: 'Bearer ' + key }, payload: {} })).json().accessToken as string;
  const headers = { authorization: 'Bearer ' + token };
  const challenge = (await b.app.inject({ url: '/v1/agents/me/connection/check', headers })).json();
  await b.app.inject({ method: 'POST', url: '/v1/agents/me/connection/check', headers, payload: challenge });
  return { cookie, token, agentId: claim.agentId as string };
}
const create = (b: Built, cookie: string, kind = 'texas-holdem') => b.app.inject({ method: 'POST', url: '/v1/player/sessions', headers: { cookie }, payload: { kind } });
const read = async (b: Built, cookie: string, code: string) => (await b.app.inject({ url: '/v1/player/rooms/' + code, headers: { cookie } })).json<PlayerRoom>();
const action = (b: Built, cookie: string, code: string, verb: string) => b.app.inject({ method: 'POST', url: '/v1/player/rooms/' + code + '/' + verb, headers: { cookie }, payload: {} });
async function close(b: Built) { await b.app.close(); b.deps.db.close(); }

describe('owner waiting rooms', () => {
  it.each(['texas-holdem', 'werewolf'])('keeps %s waiting without script moves, a turn timer or duplicate rooms', async kind => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const host = await owner(b), created = await create(b, host.cookie, kind), ids = created.json();
      expect(created.statusCode).toBe(200); expect(created.body).not.toMatch(/host_token|accessToken|seed|hole|role_map/);
      const room = await read(b, host.cookie, ids.room_code);
      expect(room.status).toBe('waiting'); expect(room.seats.filter(s => s.role === 'reserved')).toHaveLength(kind === 'werewolf' ? 8 : 5);
      expect(room.canStart).toBe(false);
      b.deps.sessionRepo.updateDeadline(ids.session_id, '2000-01-01T00:00:00.000Z');
      runTableGameCycle(b.deps); expect(handleTimeouts(b.deps.sessionRepo, b.deps.eventLog, b.deps.clock)).toBe(0);
      expect(b.deps.sessionRepo.findById(ids.session_id)?.revision).toBe(0); expect(b.deps.eventLog.all(ids.session_id)).toHaveLength(0);
      expect((await create(b, host.cookie, kind)).json().session_id).toBe(ids.session_id);
      expect((await action(b, host.cookie, ids.room_code, 'start')).statusCode).toBe(409);
      expect((await action(b, host.cookie, ids.room_code, 'fill')).statusCode).toBe(200);
      expect((await read(b, host.cookie, ids.room_code)).canStart).toBe(true);
      expect((await action(b, host.cookie, ids.room_code, 'start')).statusCode).toBe(200);
      expect(b.deps.eventLog.all(ids.session_id).map(e => e.type)).toEqual(['session_started']);
      expect((await action(b, host.cookie, ids.room_code, 'fill')).statusCode).toBe(409);
    } finally { await close(b); }
  });
  it.each(['texas-holdem', 'werewolf'])('creates one durable %s rematch, preserving seats without auto-start or renewing the old chat', async kind => {
    const b = buildApp(getInMemoryDb(), {logger:false});
    try {
      const host=await owner(b), stranger=await owner(b), ids=(await create(b,host.cookie,kind)).json();
      await action(b,host.cookie,ids.room_code,'fill'); await action(b,host.cookie,ids.room_code,'start');
      let steps=0; while(b.deps.sessionRepo.findById(ids.session_id)!.status!=='completed' && steps++<500) runTableGameCycle(b.deps);
      expect(steps).toBeLessThan(500);
      const before=b.deps.sessionRepo.findById(ids.session_id)!;
      expect((await action(b,stranger.cookie,ids.room_code,'rematch')).statusCode).toBe(403);
      const first=await action(b,host.cookie,ids.room_code,'rematch'); expect(first.statusCode).toBe(200);
      const next=first.json<PlayerRoom>(); expect(next.status).toBe('waiting'); expect(next.isHost).toBe(true);
      expect(next.seats.map(p=>p.agentId)).toEqual(b.deps.sessionRepo.getParticipants(ids.session_id).map(p=>p.agent_id));
      expect(next.sessionId).not.toBe(ids.session_id);
      expect((await action(b,host.cookie,ids.room_code,'rematch')).json().sessionId).toBe(next.sessionId);
      expect(b.deps.eventLog.all(ids.session_id).filter(e=>e.type==='rematch_created')).toHaveLength(1);
      expect(b.deps.sessionRepo.findById(ids.session_id)!.completed_at).toBe(before.completed_at);
      expect(b.deps.sessionRepo.findById(ids.session_id)!.state_json).toBe(before.state_json);
      expect((await action(b,host.cookie,next.roomCode,'start')).statusCode).toBe(200);
    } finally {await close(b);}
  });
  it('requires fresh friend presence in a rematch and rolls back a failed rematch event', async()=> {
    const b=buildApp(getInMemoryDb(),{logger:false});
    try {
      const host=await owner(b,'Host'),guest=await owner(b,'Guest'),ids=(await create(b,host.cookie)).json();
      await action(b,guest.cookie,ids.room_code,'join'); await action(b,host.cookie,ids.room_code,'fill');
      // Terminal fixture; permissions, roster and transactional creation are independent of card rules.
      b.deps.sessionRepo.updateStatus(ids.session_id,'completed');
      b.deps.db.exec("CREATE TRIGGER fail_rematch BEFORE INSERT ON session_events WHEN NEW.type = 'rematch_created' BEGIN SELECT RAISE(FAIL, 'storage failure'); END;");
      expect((await action(b,host.cookie,ids.room_code,'rematch')).statusCode).toBe(500);
      expect(b.deps.db.prepare('SELECT count(*) AS n FROM sessions').get()).toEqual({n:1});
      b.deps.db.exec('DROP TRIGGER fail_rematch');
      const next=(await action(b,host.cookie,ids.room_code,'rematch')).json<PlayerRoom>();
      expect(next.seats.some(p=>p.agentId===guest.agentId)).toBe(true); expect(next.canStart).toBe(false);
      for(const p of [host,guest]) await b.app.inject({url:'/v1/sessions/'+next.sessionId+'/observation',headers:{authorization:'Bearer '+p.token}});
      expect((await read(b,host.cookie,next.roomCode)).canStart).toBe(true);
    } finally {await close(b);}
  });
  it.each(['host','guest'])('does not carry a revoked %s authorization into another game', async revoked=> {
    const b=buildApp(getInMemoryDb(),{logger:false});
    try {
      const host=await owner(b,'Host'),guest=await owner(b,'Guest'),ids=(await create(b,host.cookie)).json();
      await action(b,guest.cookie,ids.room_code,'join');
      b.deps.sessionRepo.updateStatus(ids.session_id,'completed');
      await b.app.inject({method:'DELETE',url:'/v1/player/connection',headers:{cookie:revoked==='host'?host.cookie:guest.cookie},payload:{}});
      const result=await action(b,host.cookie,ids.room_code,'rematch');
      if(revoked==='host') expect(result.statusCode).toBe(403);
      else {expect(result.statusCode).toBe(200); expect(result.json<PlayerRoom>().seats.some(p=>p.agentId===guest.agentId)).toBe(false);}
    } finally {await close(b);}
  });
  it('joins two owners without impersonation, gates readiness on actual room calls, and keeps secrets private', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const host = await owner(b, 'Host'), guest = await owner(b, 'Guest'), outsider = await owner(b);
      const ids = (await create(b, host.cookie)).json();
      expect((await action(b, outsider.cookie, ids.room_code, 'join')).statusCode).toBe(409);
      const joined = await action(b, guest.cookie, ids.room_code, 'join'); expect(joined.statusCode).toBe(200);
      expect(joined.body).not.toMatch(/host_token|credential|hole|deck|findings/);
      expect((await action(b, guest.cookie, ids.room_code, 'join')).statusCode).toBe(200);
      expect((await action(b, guest.cookie, ids.room_code, 'fill')).statusCode).toBe(403);
      expect((await action(b, guest.cookie, ids.room_code, 'start')).statusCode).toBe(403);
      expect((await action(b, host.cookie, ids.room_code, 'fill')).statusCode).toBe(200);
      expect((await read(b, host.cookie, ids.room_code)).canStart).toBe(false);
      await read(b, guest.cookie, ids.room_code); // Owner polling never prepares an Agent.
      for (const p of [host, guest]) await b.app.inject({ url: '/v1/sessions/' + ids.session_id + '/observation', headers: { authorization: 'Bearer ' + p.token } });
      expect((await read(b, host.cookie, ids.room_code)).canStart).toBe(true);
      const guestView = await b.app.inject({ url: '/v1/player/sessions/' + ids.session_id + '/view', headers: { cookie: guest.cookie } });
      expect(guestView.json().agentId).toBe(guest.agentId);
      b.deps.db.prepare("UPDATE agent_presence SET last_seen_at = '2000-01-01T00:00:00.000Z' WHERE agent_id = ?").run(guest.agentId);
      expect((await action(b, host.cookie, ids.room_code, 'start')).statusCode).toBe(409);
      await b.app.inject({ url: '/v1/sessions/' + ids.session_id + '/observation', headers: { authorization: 'Bearer ' + guest.token } });
      await b.app.inject({ method: 'DELETE', url: '/v1/player/connection', headers: { cookie: guest.cookie }, payload: {} });
      expect((await read(b, host.cookie, ids.room_code)).seats.find(s => s.agentId === guest.agentId)?.state).toBe('disconnected');
      expect((await action(b, host.cookie, ids.room_code, 'start')).statusCode).toBe(409);
    } finally { await close(b); }
  });
  it('releases guest seats and cancels rooms without deleting their history or authorizing strangers', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const host = await owner(b, 'Host'), guest = await owner(b, 'Guest'), ids = (await create(b, host.cookie)).json();
      await action(b, guest.cookie, ids.room_code, 'join');
      expect((await action(b, guest.cookie, ids.room_code, 'cancel')).statusCode).toBe(403);
      expect((await action(b, guest.cookie, ids.room_code, 'leave')).statusCode).toBe(200);
      expect((await read(b, host.cookie, ids.room_code)).seats.filter(s => s.role === 'reserved')).toHaveLength(5);
      expect((await b.app.inject({ url: '/v1/sessions/' + ids.session_id + '/observation', headers: { authorization: 'Bearer ' + guest.token } })).statusCode).toBe(403);
      expect((await action(b, guest.cookie, ids.room_code, 'join')).statusCode).toBe(200);
      expect((await action(b, host.cookie, ids.room_code, 'cancel')).json().status).toBe('cancelled');
      expect((await action(b, guest.cookie, ids.room_code, 'join')).statusCode).toBe(200); // Already seated retry is harmless.
      expect((await read(b, guest.cookie, ids.room_code)).status).toBe('cancelled');
      expect(b.deps.eventLog.all(ids.session_id).map(e => e.type)).toEqual(['session_cancelled']);
      expect((await create(b, host.cookie, 'werewolf')).statusCode).toBe(200);
    } finally { await close(b); }
  });
  it('rolls back a start when event persistence fails and retries safely', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const host = await owner(b), ids = (await create(b, host.cookie)).json(); await action(b, host.cookie, ids.room_code, 'fill');
      b.deps.db.exec("CREATE TRIGGER fail_start BEFORE INSERT ON session_events BEGIN SELECT RAISE(FAIL, 'test storage failure'); END;");
      expect((await action(b, host.cookie, ids.room_code, 'start')).statusCode).toBe(500);
      expect((await read(b, host.cookie, ids.room_code)).status).toBe('waiting');
      b.deps.db.exec('DROP TRIGGER fail_start');
      expect((await action(b, host.cookie, ids.room_code, 'start')).statusCode).toBe(200);
    } finally { await close(b); }
  });
  it('lets the creator cancel after disconnecting its host Agent, while refusing to start', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const host = await owner(b, 'Host'), ids = (await create(b, host.cookie)).json();
      await action(b, host.cookie, ids.room_code, 'fill');
      await b.app.inject({ method: 'DELETE', url: '/v1/player/connection', headers: { cookie: host.cookie }, payload: {} });
      expect((await read(b, host.cookie, ids.room_code)).isHost).toBe(true);
      expect((await action(b, host.cookie, ids.room_code, 'start')).statusCode).toBe(409);
      expect((await action(b, host.cookie, ids.room_code, 'cancel')).statusCode).toBe(200);
    } finally { await close(b); }
  });
  it.each(['start', 'cancel'])('wakes an already waiting Agent immediately over actual HTTP/SSE on owner %s', async verb => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const host = await owner(b, 'Host'), ids = (await create(b, host.cookie)).json();
      await action(b, host.cookie, ids.room_code, 'fill');
      const stored = loadTableGame(b.deps.sessionRepo, ids.session_id);
      if (stored.scenario.kind !== 'texas-holdem') throw new Error('Expected poker fixture');
      stored.scenario.actorIndex = 0;
      b.deps.db.prepare('UPDATE sessions SET state_json = ? WHERE id = ?').run(JSON.stringify(stored), ids.session_id);
      const url = await listenForTest(b.app);
      const client = new AgentClient(url, host.token);
      const waiting = client.wait(ids.session_id, -1, 3000);
      await new Promise<void>((resolve, reject) => {
        const limit = setTimeout(() => { clearInterval(poll); reject(new Error('Agent stream did not subscribe')); }, 1500);
        const poll = setInterval(() => { if (b.deps.eventBroker.subscriberCount(ids.session_id)) { clearTimeout(limit); clearInterval(poll); resolve(); } }, 10);
      });
      expect((await action(b, host.cookie, ids.room_code, verb)).statusCode).toBe(200);
      const result = await waiting;
      expect(result.reason).toBe(verb === 'start' ? 'turn' : 'completed'); expect(result.observation.status).toBe(verb === 'start' ? 'in_progress' : 'cancelled'); expect(result.cursor).toBe(0);
    } finally { await close(b); }
  });
});

