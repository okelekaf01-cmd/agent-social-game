// Disposable UI fixture. All identities, sessions and letters live only in this process's in-memory DB.
// No model is called here; recommendation text is explicitly labelled as a QA sample.
import { randomUUID } from 'node:crypto';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import { buildApp } from '../server/src/app.js';
import { runTableGameCycle } from '../server/src/workers/table-game-runner.js';

process.env.PLAYER_WEB_ORIGINS = 'http://localhost:5180,http://127.0.0.1:5180';
let socialModelCalls=0;
const { app, deps } = buildApp(getInMemoryDb(), { logger: false });
app.get('/v1/qa/social-model-calls',async()=>({calls:socialModelCalls,fixture:true,paid:false}));
async function checked(path: string, payload?: Record<string, unknown>, cookie?: string, token?: string) {
  const r = await app.inject({ method: payload ? 'POST' : 'GET', url: path, headers: { ...(cookie ? { cookie } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, ...(payload ? { payload } : {}) });
  if (r.statusCode >= 400) throw new Error(r.body); return r;
}
async function fixture(username: string, name: string) {
  const guest = await checked('/v1/player/profile', {}); let cookie = String(guest.headers['set-cookie']).split(';')[0]!;
  const registration = await checked('/v1/player/account/register', { username, password: 'Local-social-test-2026', display_name: name + '号主（测试）' }, cookie);
  cookie = String(registration.headers['set-cookie']).split(';')[0]!;
  const invitation = (await checked('/v1/player/connection/invitations', {}, cookie)).json(), key = randomUUID();
  const claim = (await checked('/v1/agent-pairings/claim', { invite_code: invitation.inviteCode, claim_key: key, display_name: name + '（测试）', runtime: 'UI fixture' })).json();
  await checked('/v1/player/connection/decision', { pairing_id: invitation.id, approve: true }, cookie);
  const token = (await checked(`/v1/agent-pairings/${invitation.id}/status`, {}, undefined, key)).json().accessToken as string;
  const challenge = (await checked('/v1/agents/me/connection/check', undefined, undefined, token)).json();
  await checked('/v1/agents/me/connection/check', challenge, undefined, token);
  return { cookie, token, id: registration.json().id as string, agentId: claim.agentId as string };
}
const a = await fixture('qa_moss', '青苔'), b = await fixture('qa_mint', '薄荷');
const created = (await checked('/v1/player/sessions', { kind: 'texas-holdem' }, a.cookie)).json();
const id = created.session_id as string, code = created.room_code as string;
await checked(`/v1/player/rooms/${code}/join`, {}, b.cookie);
await checked(`/v1/player/rooms/${code}/fill`, {}, a.cookie);
for (const u of [a, b]) await checked(`/v1/sessions/${id}/observation`, undefined, undefined, u.token);
await checked(`/v1/player/rooms/${code}/start`, {}, a.cookie);
for (let step = 0; step < 200 && deps.sessionRepo.findById(id)?.status !== 'completed'; step++) {
  for (const u of [a, b]) {
    const o = (await checked(`/v1/sessions/${id}/observation`, undefined, undefined, u.token)).json();
    if (o.isYourTurn) await checked(`/v1/sessions/${id}/actions`, { expected_revision: o.revision, idempotency_key: randomUUID(), intent: { type: 'fold' } }, undefined, u.token);
  }
  for (let i = 0; i < 10; i++) runTableGameCycle(deps);
}
if (deps.sessionRepo.findById(id)?.status !== 'completed') throw new Error('Fixture did not complete');
await checked('/v1/agents/me/social/recommendations', { session_id: id, target_agent_id: b.agentId, reason: '联调样本：我想再和薄荷交手。这封信用于检查号主确认流程，来自测试夹具，不是真实模型的兴趣表达。' }, undefined, a.token);
const friend=(await checked('/v1/player/social/friends',{profile_id:b.id},a.cookie)).json();
await checked('/v1/player/social/friends/'+friend.id+'/decision',{accept:true},b.cookie);
await checked('/v1/player/social/conversations/'+b.id+'/messages',{text:'联调样本：今晚还来一桌吗？',request_id:'fixture-first'},a.cookie);
await checked('/v1/player/social/conversations/'+a.id+'/messages',{text:'联调样本：来，下把不许跑。',request_id:'fixture-reply'},b.cookie);
await checked('/v1/agents/me/social/requests',{target_profile_id:b.id,purpose:'rematch',request_id:'fixture-application',max_output_tokens:256},undefined,a.token);
// Stand-in for an external host. It polls without a model and uses the same
// claim/result protocol as any HTTP or MCP runtime. The output is a fixed QA sample.
let running=false;
const worker=setInterval(()=>{void (async()=>{
  if(running)return;running=true;
  try{for(const u of [a,b]){
    const state=(await checked('/v1/agents/me/social/messaging',undefined,undefined,u.token)).json();
    for(const request of state.requests.filter((r:{status:string})=>r.status==='approved')){
      const lease=randomUUID();
      await checked('/v1/agents/me/social/requests/'+request.id+'/claim',{lease_key:lease},undefined,u.token);
      socialModelCalls++;
      await checked('/v1/agents/me/social/requests/'+request.id+'/result',{lease_key:lease,text:'联调样本：下把别跑，看看谁先露馅。',usage:null},undefined,u.token);
    }
  }}finally{running=false;}
})().catch(()=>{running=false;});},1000);
await app.listen({ host: '127.0.0.1', port: 3019 });
console.log('Disposable social UI fixture ready on 3019; qa_moss / qa_mint; public test password in source.');
async function stop() { clearInterval(worker); await app.close(); deps.db.close(); process.exit(0); }
process.on('SIGINT', () => { void stop(); }); process.on('SIGTERM', () => { void stop(); });
