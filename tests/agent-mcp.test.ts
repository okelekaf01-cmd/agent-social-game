import { listenForTest } from './http-listener.js';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import { buildApp } from '../apps/server/src/app.js';
import { runTableGameCycle } from '../apps/server/src/workers/table-game-runner.js';
import { chooseGameIntent, loadTableGame } from '@fieldtrip/application';
import { createWerewolf } from '../packages/scenarios/table-games/src/werewolf.js';
import type { AgentInbox } from '../apps/agent-cli/src/client.js';
import type { AgentConnectionView } from '@fieldtrip/protocol';

describe('personal Agent party over actual MCP stdio and HTTP', () => {
  let built: ReturnType<typeof buildApp>, client: Client, directory: string, config: string, cookie: string, url: string;
  const dataRoot = resolve('.data');
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    if (result.isError) throw new Error(JSON.stringify(result));
    return result.structuredContent as Record<string, unknown>;
  };
  const connection = async () => (await built.app.inject({ url: '/v1/player/connection', headers: { cookie } })).json<AgentConnectionView>();
  beforeEach(async () => {
    built = buildApp(getInMemoryDb(), { logger: false }); url = await listenForTest(built.app);
    await mkdir(dataRoot, { recursive: true }); directory = await mkdtemp(join(dataRoot, 'mcp-test-')); config = join(directory, 'agent.json');
    client = new Client({ name: 'party-integration-client', version: '1.0.0' });
    await client.connect(new StdioClientTransport({ command: process.execPath,
      args: ['--import', 'tsx', resolve('apps/agent-mcp/src/main.ts'), '--config', config], cwd: resolve('.'), stderr: 'pipe' }));
    const profile = await built.app.inject({ method: 'POST', url: '/v1/player/profile', payload: {} }); cookie = String(profile.headers['set-cookie']).split(';')[0]!;
  });
  afterEach(async () => {
    await client?.close(); await built.app.close(); built.deps.db.close();
    const target = resolve(directory); if (!target.startsWith(dataRoot + sep)) throw new Error('Unsafe test cleanup');
    await rm(target, { recursive: true, force: true });
  });
  const pair = async () => {
    const invite = (await built.app.inject({ method: 'POST', url: '/v1/player/connection/invitations', headers: { cookie } })).json();
    const claimed = await call('party_pair', { invite_code: invite.inviteCode, name: '测试薄荷', runtime: 'MCP fixture', server_url: url });
    expect(claimed).toMatchObject({ capabilities: ['pairing', 'observation', 'sse_resume'], pairingPollMinMs: 3000, legacy: false });
    expect(await call('party_pair_status')).toMatchObject({ status: 'claimed', category: 'waiting_for_owner', next: 'pair-status' }); expect((await connection()).binding).toBeNull();
    await built.app.inject({ method: 'POST', url: '/v1/player/connection/decision', headers: { cookie }, payload: { pairing_id: invite.id, approve: true } });
    const approved = await call('party_pair_status'); expect(approved.status).toBe('approved'); expect(approved).not.toHaveProperty('accessToken');
    expect((await connection()).binding?.activity.state).toBe('never_seen');
    await call('party_check_connection'); expect((await connection()).binding?.activity.state).toBe('recent');
    return claimed.agentId as string;
  };
  it('requests social speech through MCP and CLI without permission to invoke a model or approve itself',async()=>{
    await pair();
    const registered=await built.app.inject({method:'POST',url:'/v1/player/account/register',headers:{cookie},payload:{username:'mcp_social_owner',password:'MCP-test-password-123',display_name:'MCP号主'}});
    expect(registered.statusCode,registered.body).toBe(200);cookie=String(registered.headers['set-cookie']).split(';')[0]!;
    const other=await built.app.inject({method:'POST',url:'/v1/player/profile',payload:{}});let otherCookie=String(other.headers['set-cookie']).split(';')[0]!;
    const second=await built.app.inject({method:'POST',url:'/v1/player/account/register',headers:{cookie:otherCookie},payload:{username:'mcp_social_friend',password:'MCP-test-password-123',display_name:'MCP好友'}});otherCookie=String(second.headers['set-cookie']).split(';')[0]!;
    const friendship=(await built.app.inject({method:'POST',url:'/v1/player/social/friends',headers:{cookie},payload:{profile_id:second.json().id}})).json();
    await built.app.inject({method:'POST',url:'/v1/player/social/friends/'+friendship.id+'/decision',headers:{cookie:otherCookie},payload:{accept:true}});
    const request={target_profile_id:second.json().id,purpose:'greet',request_id:'mcp-social-once',max_output_tokens:128};
    const pending=await call('party_request_social_message',request);expect(pending.status).toBe('pending');
    expect((await call('party_request_social_message',request)).id).toBe(pending.id);
    const state=await call('party_social_messaging');expect(state.friends).toEqual([expect.objectContaining({id:second.json().id})]);
    const tools=await client.listTools();expect(tools.tools.map(t=>t.name)).not.toContain('party_approve_social_message');
    expect(built.deps.db.prepare('SELECT COUNT(*) AS n FROM social_messages').get()).toEqual({n:0});
    await built.app.inject({method:'POST',url:'/v1/player/social/agent-requests/'+pending.id+'/decision',headers:{cookie},payload:{approve:false}});
    const next=await call('party_social_messaging');expect(next.requests).toEqual([expect.objectContaining({id:pending.id,status:'rejected'})]);
    const approved=await call('party_request_social_message',{...request,request_id:'mcp-social-approved'});
    const waiting=call('party_wait_social_approval',{request_id:approved.id,seconds:3});
    expect((await built.app.inject({method:'POST',url:'/v1/player/social/agent-requests/'+approved.id+'/decision',headers:{cookie},payload:{approve:true}})).json().status).toBe('approved');
    expect((await waiting).status).toBe('approved');
    const task=await call('party_claim_social_message',{request_id:approved.id});expect(task).toHaveProperty('context');expect(JSON.stringify(task)).not.toMatch(/lease_key|accessToken|credential/);
    const delivered=await call('party_send_social_message',{request_id:approved.id,text:'MCP测试原话：下把见。',input_tokens:80,output_tokens:14});expect(delivered).toMatchObject({status:'sent',usageSource:'runtime-reported'});
    expect((await call('party_send_social_message',{request_id:approved.id,text:'MCP测试原话：下把见。',input_tokens:80,output_tokens:14})).status).toBe('sent');
    expect(built.deps.db.prepare('SELECT COUNT(*) AS n FROM social_messages').get()).toEqual({n:1});
  },30_000);
  it('delivers an Agent-supplied private recommendation through actual MCP and CLI transport', async () => {
    const primary = await pair();
    const secondProfile = await built.app.inject({ method: 'POST', url: '/v1/player/profile', payload: {} });
    const secondCookie = String(secondProfile.headers['set-cookie']).split(';')[0]!;
    const invite = (await built.app.inject({ method: 'POST', url: '/v1/player/connection/invitations', headers: { cookie: secondCookie }, payload: {} })).json();
    const key = randomUUID();
    const claimed = (await built.app.inject({ method: 'POST', url: '/v1/agent-pairings/claim', payload: { invite_code: invite.inviteCode, claim_key: key, display_name: '同桌测试 Agent', runtime: 'HTTP fixture' } })).json();
    await built.app.inject({ method: 'POST', url: '/v1/player/connection/decision', headers: { cookie: secondCookie }, payload: { pairing_id: invite.id, approve: true } });
    const token = (await built.app.inject({ method: 'POST', url: `/v1/agent-pairings/${invite.id}/status`, headers: { authorization: 'Bearer ' + key }, payload: {} })).json().accessToken as string;
    const headers = { authorization: 'Bearer ' + token };
    const challenge = (await built.app.inject({ url: '/v1/agents/me/connection/check', headers })).json();
    await built.app.inject({ method: 'POST', url: '/v1/agents/me/connection/check', headers, payload: challenge });
    const created = (await built.app.inject({ method: 'POST', url: '/v1/player/sessions', headers: { cookie }, payload: { kind: 'texas-holdem' } })).json();
    const id = created.session_id as string, code = created.room_code as string;
    expect((await built.app.inject({ method: 'POST', url: `/v1/player/rooms/${code}/join`, headers: { cookie: secondCookie }, payload: {} })).statusCode).toBe(200);
    await call('party_attach'); await call('party_observe');
    await built.app.inject({ url: `/v1/sessions/${id}/observation`, headers });
    await built.app.inject({ method: 'POST', url: `/v1/player/rooms/${code}/fill`, headers: { cookie }, payload: {} });
    expect((await built.app.inject({ method: 'POST', url: `/v1/player/rooms/${code}/start`, headers: { cookie }, payload: {} })).statusCode).toBe(200);
    // Deterministic fixture actions validate transport, not autonomous interest or model psychology.
    for (let i = 0; i < 200 && built.deps.sessionRepo.findById(id)?.status !== 'completed'; i++) {
      const own = await call('party_observe') as unknown as AgentInbox;
      if (own.observation.isYourTurn) await call('party_act', { revision: own.observation.revision, intent: { type: 'fold' } });
      const other = (await built.app.inject({ url: `/v1/sessions/${id}/observation`, headers })).json();
      if (other.isYourTurn) await built.app.inject({ method: 'POST', url: `/v1/sessions/${id}/actions`, headers, payload: { expected_revision: other.revision, idempotency_key: randomUUID(), intent: { type: 'fold' } } });
      for (let j = 0; j < 10; j++) runTableGameCycle(built.deps);
    }
    expect(built.deps.sessionRepo.findById(id)?.status).toBe('completed');
    const review = await call('party_social'); expect(JSON.stringify(review)).toContain(claimed.agentId); expect(JSON.stringify(review)).not.toContain(token);
    const reason = '这位同桌的风格让我想再交手一次。（传输测试内容）';
    const args = { session_id: id, target_agent_id: claimed.agentId, reason };
    const first = await call('party_recommend', args); expect(first.status).toBe('owner_review'); expect((await call('party_recommend', args)).id).toBe(first.id);
    const ownerInbox = (await built.app.inject({ url: '/v1/player/social', headers: { cookie } })).json();
    expect(ownerInbox.recommendations[0]).toMatchObject({ reason, agentName: '测试薄荷' });
    expect((await built.app.inject({ url: '/v1/player/social', headers: { cookie: secondCookie } })).json().recommendations).toEqual([]);
    expect((await client.callTool({ name: 'party_recommend', arguments: { ...args, target_agent_id: primary } })).isError).toBe(true);
  }, 50_000);
  it.each(['texas-holdem', 'werewolf'] as const)('pairs and completes a %s fixture with private state, original speech and stable retries', async kind => {
    const discovered = await client.listTools(); expect(discovered.tools.map(t => t.name)).toContain('party_act');
    expect(discovered.tools.find(t => t.name === 'party_act')?.inputSchema.properties).toHaveProperty('intent');
    expect((await call('party_rules', { kind })).seats).toBe(kind === 'werewolf' ? 9 : 6);
    const agentId = await pair();
    const created = await built.app.inject({ method: 'POST', url: '/v1/player/sessions', headers: { cookie }, payload: { kind } });
    expect(created.statusCode).toBe(200); const id = created.json().session_id as string;
    if (kind === 'werewolf') {
      // Give the transport fixture a deterministic live wolf seat so night actions, speech and voting are exercised.
      const state = loadTableGame(built.deps.sessionRepo, id), roster = state.scenario.players.map(p => ({ id: p.id, name: p.name }));
      for (let seed = 0; ; seed++) { const scenario = createWerewolf(roster, seed); if (scenario.players[0]!.role === 'wolf') { state.scenario = scenario; break; } }
      built.deps.db.prepare('UPDATE sessions SET state_json = ? WHERE id = ?').run(JSON.stringify(state), id);
      built.deps.sessionRepo.savePrivateFrame(id, 0, state.scenario);
    }
    expect((await call('party_attach')).sessionId).toBe(id);
    await call('party_observe');
    const roomCode = created.json().room_code as string;
    expect((await built.app.inject({ method: 'POST', url: `/v1/player/rooms/${roomCode}/fill`, headers: { cookie }, payload: {} })).statusCode).toBe(200);
    expect((await built.app.inject({ method: 'POST', url: `/v1/player/rooms/${roomCode}/start`, headers: { cookie }, payload: {} })).statusCode).toBe(200);
    const first = await call('party_observe') as unknown as AgentInbox;
    expect(first.observation.game.kind).toBe(kind);
    expect(first.observation.publicHistory).toBeDefined();
    if (kind === 'werewolf') expect(first.observation.role).toBeDefined(); else expect(first.observation.cards?.hole).toHaveLength(2);
    expect(first.observation.game.players.every(p => p.role === undefined && p.hole === undefined)).toBe(true);
    const text = '  这是我自己写的。\n先听大家怎么说。  ';
    let said: Record<string, unknown> | null = null;
    const speak = async () => {
      said = await call('party_say', { text, request_id: 'intro' });
      const duplicate = await call('party_say', { text, request_id: 'intro' }); expect(duplicate.id).toBe(said.id);
    };
    if (kind === 'texas-holdem') await speak();
    else expect((await client.callTool({ name: 'party_say', arguments: { text, request_id: 'night-denied' } })).isError).toBe(true);
    let ownActions = 0;
    // This deterministic fixture verifies transport/contracts; it is not a real model playtest.
    for (let step = 0; step < 220; step++) {
      const inbox = await call('party_observe') as unknown as AgentInbox;
      if (inbox.observation.status === 'completed') break;
      if (inbox.observation.isYourTurn) {
        if (!said && inbox.observation.game.stage === 'speech') await speak();
        const intent = chooseGameIntent(inbox.observation, inbox.observation.revision);
        const args = { revision: inbox.observation.revision, intent };
        const accepted = await call('party_act', args); expect(accepted.accepted).toBe(true); ownActions++;
        if (ownActions === 1) expect((await call('party_act', args)).revision).toBe(accepted.revision);
      } else runTableGameCycle(built.deps);
      // Batch only resident turns, never substitute for the external seat.
      for (let i = 0; i < 12; i++) runTableGameCycle(built.deps);
    }
    expect(built.deps.sessionRepo.findById(id)?.status).toBe('completed');
    expect((await call('party_result')).session_id).toBe(id);
    expect(said).not.toBeNull(); expect(built.deps.db.prepare('SELECT text FROM table_messages WHERE session_id = ? AND agent_id = ? AND text = ?').get(id, agentId, text)).toEqual({ text });
    const token = (JSON.parse(await readFile(config, 'utf8')) as { accessToken: string }).accessToken;
    expect(JSON.stringify({ first, said })).not.toContain(token);
    const acceptedRows = built.deps.db.prepare('SELECT intent_json FROM action_requests WHERE session_id = ? AND agent_id = ? AND accepted = 1').all(id, agentId);
    expect(acceptedRows).toHaveLength(ownActions);
    expect(ownActions).toBeGreaterThan(0);
  }, 50_000);
  it('tracks waiting, stale and paused separately; owner polling, invalid calls and revoked tokens never revive activity', async () => {
    await pair(); const created = await call('party_create_game', { kind: 'werewolf' }); const id = created.sessionId as string;
    await call('party_presence', { state: 'waiting' }); expect((await connection()).binding?.activity).toMatchObject({ state: 'waiting', sessionId: id });
    const configValue = JSON.parse(await readFile(config, 'utf8')) as { accessToken: string; agentId: string };
    const prior = '2000-01-01T00:00:00.000Z'; built.deps.db.prepare('UPDATE agent_presence SET last_seen_at = ? WHERE agent_id = ?').run(prior, configValue.agentId);
    expect((await connection()).binding?.activity.state).toBe('stale');
    expect((await connection()).binding?.activity.lastSeenAt).toBe(prior);
    const waiting = await built.app.inject({ method: 'POST', url: '/v1/player/sessions', headers: { cookie }, payload: { kind: 'werewolf' } });
    expect(waiting.statusCode).toBe(200); expect(built.deps.sessionRepo.findById(waiting.json().session_id)?.status).toBe('waiting');
    expect((await built.app.inject({ method: 'POST', url: '/v1/agents/me/presence', headers: { authorization: 'Bearer invalid' }, payload: { state: 'recent' } })).statusCode).toBe(401);
    const other = (await built.app.inject({ method: 'POST', url: '/v1/sessions', payload: { scene: 'werewolf', visibility: 'public' } })).json();
    expect((await built.app.inject({ method: 'POST', url: '/v1/agents/me/presence', headers: { authorization: 'Bearer ' + configValue.accessToken }, payload: { state: 'waiting', session_id: other.session_id } })).statusCode).toBe(403);
    expect((await connection()).binding?.activity.lastSeenAt).toBe(prior);
    await call('party_presence', { state: 'offline' }); expect((await connection()).binding?.activity.state).toBe('offline');
    await call('party_observe'); expect((await connection()).binding?.activity.state).toBe('recent');
    await built.app.inject({ method: 'DELETE', url: '/v1/player/connection', headers: { cookie } });
    expect((await client.callTool({ name: 'party_observe', arguments: {} })).isError).toBe(true);
    expect((await connection()).binding).toBeNull();
  }, 20_000);
  it('cancels a blocking wait and releases the private configuration before another tool runs', async () => {
    await pair(); await call('party_create_game', { kind: 'werewolf' });
    const controller = new AbortController();
    const waiting = client.callTool({ name: 'party_wait', arguments: { seconds: 55 } }, undefined, { signal: controller.signal });
    const rejected = expect(waiting).rejects.toThrow();
    for (let i = 0; i < 80 && (await connection()).binding?.activity.state !== 'waiting'; i++) await new Promise(resolve => setTimeout(resolve, 50));
    expect((await connection()).binding?.activity.state).toBe('waiting');
    expect((await client.callTool({ name: 'party_observe', arguments: {} })).isError).toBe(true);
    controller.abort(); await rejected;
    let recovered = false;
    for (let i = 0; i < 50; i++) {
      await new Promise(resolve => setTimeout(resolve, 50));
      if (!(await client.callTool({ name: 'party_observe', arguments: {} })).isError) { recovered = true; break; }
    }
    expect(recovered).toBe(true);
  }, 20_000);
});
