import {randomUUID} from 'node:crypto';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {getInMemoryDb} from '@fieldtrip/infrastructure';
import {buildApp} from '../apps/server/src/app.js';
import {applySchemaMigrations} from '../packages/infrastructure/src/migrations.js';
import {listenForTest} from './http-listener.js';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {resolve,join,sep} from 'node:path';

type Built=ReturnType<typeof buildApp>;
type User={id:string;cookie:string;agentId:string;token:string};
const cookieOf=(r:{headers:Record<string,unknown>})=>String(r.headers['set-cookie']).split(';')[0]!;
const call=(b:Built,u:User,path:string,payload?:unknown,method:'GET'|'POST'|'DELETE'=payload===undefined?'GET':'POST')=>b.app.inject({method,url:'/v1/player/social'+path,headers:{cookie:u.cookie},...(payload===undefined?{}:{payload:payload as Record<string,unknown>})});
const agent=(b:Built,u:User,path:string,payload?:unknown)=>b.app.inject({method:payload===undefined?'GET':'POST',url:'/v1/agents/me/social'+path,headers:{authorization:'Bearer '+u.token},...(payload===undefined?{}:{payload:payload as Record<string,unknown>})});
async function user(b:Built,name:string):Promise<User>{
  const guest=await b.app.inject({method:'POST',url:'/v1/player/profile',payload:{}});
  const registered=await b.app.inject({method:'POST',url:'/v1/player/account/register',headers:{cookie:cookieOf(guest)},payload:{username:name,password:'a-test-password-123',display_name:name}});
  expect(registered.statusCode,registered.body).toBe(200);
  const u={id:registered.json().id,cookie:cookieOf(registered),agentId:'',token:''};
  const inv=await b.app.inject({method:'POST',url:'/v1/player/connection/invitations',headers:{cookie:u.cookie},payload:{}}),key=randomUUID();
  const claim=await b.app.inject({method:'POST',url:'/v1/agent-pairings/claim',payload:{invite_code:inv.json().inviteCode,claim_key:key,display_name:name+'Agent',runtime:'consent-test'}});
  u.agentId=claim.json().agentId;
  expect((await b.app.inject({method:'POST',url:'/v1/player/connection/decision',headers:{cookie:u.cookie},payload:{pairing_id:inv.json().id,approve:true}})).statusCode).toBe(200);
  u.token=(await b.app.inject({method:'POST',url:'/v1/agent-pairings/'+inv.json().id+'/status',headers:{authorization:'Bearer '+key},payload:{}})).json().accessToken;
  return u;
}
async function friends(b:Built,a:User,c:User){const r=await call(b,a,'/friends',{profile_id:c.id});expect(r.statusCode,r.body).toBe(200);expect((await call(b,c,'/friends/'+r.json().id+'/decision',{accept:true})).statusCode).toBe(200);return r.json().id as string;}
const request=(b:Built,a:User,c:User,key:string=randomUUID(),purpose='greet')=>agent(b,a,'/requests',{target_profile_id:c.id,purpose,request_id:key,max_output_tokens:256});
const result={text:'下把别跑，看看谁先露馅。',completed:true,usage:{inputTokens:125,outputTokens:21}};

describe('social messaging and pre-generation owner permission',()=>{
  let b:Built,a:User,c:User,third:User;
  beforeEach(async()=>{b=buildApp(getInMemoryDb(),{logger:false});a=await user(b,'sender');c=await user(b,'receiver');third=await user(b,'stranger');await friends(b,a,c);});
  afterEach(async()=>{await b.app.close();b.deps.db.close();vi.unstubAllGlobals();});
  it('creates a private application without invoking a model, freezes scope and isolates owner approval',async()=>{
    const r=await request(b,a,c,'single');expect(r.statusCode,r.body).toBe(200);expect(r.json()).toMatchObject({status:'pending',target:{id:c.id},maxOutputTokens:256});
    expect((await request(b,a,c,'single')).json().id).toBe(r.json().id);
    expect((await request(b,a,third,'single')).statusCode).toBe(403);
    expect((await request(b,a,c,'single','rematch')).statusCode).toBe(409);
    expect((await call(b,c,'/state')).body).not.toContain(r.json().id);expect((await call(b,third,'/state')).body).not.toContain(r.json().id);
    expect((await call(b,c,`/agent-requests/${r.json().id}/decision`,{approve:true})).statusCode).toBe(403);
    
  });
  it('approval never generates or sends; replayed decisions allow exactly one leased delivery',async()=>{
    const id=(await request(b,a,c)).json().id,lease=randomUUID();
    const approvals=await Promise.all([call(b,a,`/agent-requests/${id}/decision`,{approve:true}),call(b,a,`/agent-requests/${id}/decision`,{approve:true})]);
    for(const response of approvals)expect(response.json().status).toBe('approved');
    expect(b.deps.db.prepare('SELECT COUNT(*) AS n FROM social_messages').get()).toEqual({n:0});
    await agent(b,a,`/requests/${id}/claim`,{lease_key:lease});
    const body={lease_key:lease,text:result.text,usage:result.usage};
    for(let i=0;i<2;i++)expect((await agent(b,a,`/requests/${id}/result`,body)).json().status).toBe('sent');
    expect((await call(b,a,`/agent-requests/${id}/decision`,{approve:true})).json().status).toBe('sent');
    const received=(await call(b,c,'/conversations/'+a.id)).json();expect(received.messages).toEqual([expect.objectContaining({actor:'agent',agentId:a.agentId,text:result.text})]);
    expect((await call(b,c,'/state')).json().agentRequests).toHaveLength(0);
  });
  it('rejected, cancelled and expired applications never call a model',async()=>{
    const r=await request(b,a,c);expect((await call(b,a,`/agent-requests/${r.json().id}/decision`,{approve:false})).json().status).toBe('rejected');
    const cancelled=await request(b,a,c);await call(b,a,'/agent-requests/'+cancelled.json().id,undefined,'DELETE');
    const expired=await request(b,a,c);b.deps.db.prepare("UPDATE social_agent_requests SET expires_at='2000-01-01' WHERE id=?").run(expired.json().id);
    for(const id of [r.json().id,cancelled.json().id,expired.json().id])expect((await call(b,a,`/agent-requests/${id}/decision`,{approve:true})).json().status).not.toBe('sent');
  });
  it('requires a fresh recipient-owner approval before an Agent reply',async()=>{
    const id=(await request(b,a,c)).json().id,lease=randomUUID();
    await call(b,a,`/agent-requests/${id}/decision`,{approve:true});await agent(b,a,`/requests/${id}/claim`,{lease_key:lease});
    await agent(b,a,`/requests/${id}/result`,{lease_key:lease,text:result.text});
    const reply=await request(b,c,a,randomUUID(),'reply');expect(reply.json().status).toBe('pending');
    expect((await agent(b,c,`/requests/${reply.json().id}/claim`,{lease_key:randomUUID()})).statusCode).toBe(409);
    expect((await call(b,a,`/agent-requests/${reply.json().id}/decision`,{approve:true})).statusCode).toBe(403);
    expect((await call(b,c,`/agent-requests/${reply.json().id}/decision`,{approve:true})).json().status).toBe('approved');
  });
  it('records host failure and stale uncertainty without permitting inference retry',async()=>{
    const id=(await request(b,a,c)).json().id,lease=randomUUID();
    await call(b,a,`/agent-requests/${id}/decision`,{approve:true});await agent(b,a,`/requests/${id}/claim`,{lease_key:lease});
    const failed=await agent(b,a,`/requests/${id}/result`,{lease_key:lease,failed:true,usage:result.usage});
    expect(failed.json()).toMatchObject({status:'failed',usage:result.usage,usageSource:'runtime-reported'});
    expect((await agent(b,a,`/requests/${id}/claim`,{lease_key:lease})).statusCode).toBe(409);
    const stale=(await request(b,a,c)).json().id,key=randomUUID();await call(b,a,`/agent-requests/${stale}/decision`,{approve:true});await agent(b,a,`/requests/${stale}/claim`,{lease_key:key});
    b.deps.db.prepare("UPDATE social_agent_requests SET updated_at='2000-01-01' WHERE id=?").run(stale);
    const state=(await call(b,a,'/state')).json().agentRequests.find((r:{id:string})=>r.id===stale);expect(state).toMatchObject({status:'failed',error:expect.stringContaining('可能已产生费用')});
    expect((await agent(b,a,`/requests/${stale}/claim`,{lease_key:key})).statusCode).toBe(409);
    expect((await call(b,c,'/conversations/'+a.id)).json().messages).toHaveLength(0);
  });
  it('rechecks block and receiving preferences after claim and prevents late delivery',async()=>{
    const id=(await request(b,a,c)).json().id,lease=randomUUID();await call(b,a,`/agent-requests/${id}/decision`,{approve:true});await agent(b,a,`/requests/${id}/claim`,{lease_key:lease});
    await call(b,c,'/blocks/'+a.id,{});
    expect((await agent(b,a,`/requests/${id}/result`,{lease_key:lease,text:result.text,usage:result.usage})).json()).toMatchObject({status:'cancelled',usage:result.usage});
    expect(b.deps.db.prepare('SELECT COUNT(*) AS n FROM social_messages').get()).toEqual({n:0});
    expect((await call(b,a,'/conversations/'+c.id+'/messages',{text:'绕过拉黑',request_id:'blocked'})).statusCode).toBe(403);
    expect((await call(b,a,'/friends',{profile_id:c.id})).statusCode).toBe(403);expect((await request(b,a,c)).statusCode).toBe(403);
  });
  it('denies revoked bindings before generation and stale provider approvals',async()=>{
    const r=await request(b,a,c);await b.app.inject({method:'DELETE',url:'/v1/player/connection',headers:{cookie:a.cookie}});
    expect((await call(b,a,`/agent-requests/${r.json().id}/decision`,{approve:true})).statusCode).toBe(403);
  });
  it('cancels legacy server-executed approvals on migration without erasing messages',async()=>{
    const id=(await request(b,a,c)).json().id;
    b.deps.db.prepare("UPDATE social_agent_requests SET executor='server' WHERE id=?").run(id);
    applySchemaMigrations(b.deps.db);applySchemaMigrations(b.deps.db);
    expect((await call(b,a,'/state')).json().agentRequests[0].status).toBe('cancelled');
    expect((await agent(b,a,`/requests/${id}/claim`,{lease_key:randomUUID()})).statusCode).toBe(403);
  });
  it('does not accept a server executor, provider, model or caller-supplied runtime',async()=>{
    for(const override of [{executor:'server'},{runtime_provider:'https://untrusted'},{runtime_model:'paid-model'},{runtime:'forged'}]){
      expect((await agent(b,a,'/requests',{target_profile_id:c.id,purpose:'greet',request_id:randomUUID(),...override})).statusCode).toBe(400);
    }
    const view=(await request(b,a,c)).json();expect(view.runtime).toBe('consent-test');expect(view).not.toHaveProperty('model');expect(view).not.toHaveProperty('provider');
  });
  it('frozen context has sender direction, bounded size and excludes unrelated conversations',async()=>{
    await call(b,a,'/conversations/'+c.id+'/messages',{text:'自己的话',request_id:'self'});
    await call(b,c,'/conversations/'+a.id+'/messages',{text:'对方的话',request_id:'peer'});
    await friends(b,a,third);await call(b,a,'/conversations/'+third.id+'/messages',{text:'不属于这个收件人的私聊',request_id:'other'});
    const r=await request(b,a,c),context=(await call(b,a,'/state')).json().agentRequests[0].contextPreview;expect(context.length).toBeLessThanOrEqual(2400);expect(context).not.toContain('不属于这个收件人');
    expect(JSON.parse(context).messages).toEqual([{side:'self',speaker:'owner',text:'自己的话'},{side:'friend',speaker:'owner',text:'对方的话'}]);
    await call(b,c,'/conversations/'+a.id+'/messages',{text:'审批后续消息不会悄悄扩大上下文',request_id:'new'});
    await call(b,a,`/agent-requests/${r.json().id}/decision`,{approve:true});const task=await agent(b,a,`/requests/${r.json().id}/claim`,{lease_key:randomUUID()});expect(task.json().context).toBe(context);
  });
  it('persists human messages, paginates, tracks monotonic read cursors and denies impersonation',async()=>{
    for(let i=0;i<4;i++){const sent=await call(b,a,'/conversations/'+c.id+'/messages',{text:'你好 '+i,request_id:String(i)});expect(sent.statusCode,sent.body).toBe(200);}
    const duplicate=await call(b,a,'/conversations/'+c.id+'/messages',{text:'你好 3',request_id:'3'});expect(duplicate.statusCode).toBe(200);
    const list=(await call(b,c,'/conversations/'+a.id)).json();expect(list.messages).toHaveLength(4);
    expect((await call(b,c,'/state')).json().conversations[0].unread).toBe(4);
    const signal=await agent(b,c,'/messaging');expect(signal.json().incoming).toEqual([expect.objectContaining({person:{...signal.json().incoming[0].person,id:a.id},messageSeq:list.messages[3].seq})]);expect(signal.body).not.toContain('你好 3');
    await call(b,c,'/conversations/'+a.id+'/read',{seq:list.messages[2].seq});await call(b,c,'/conversations/'+a.id+'/read',{seq:list.messages[0].seq});expect((await call(b,c,'/state')).json().conversations[0].unread).toBe(1);
    expect((await call(b,c,'/conversations/'+a.id+'?before='+list.messages[2].seq)).json().messages).toHaveLength(2);
    expect((await call(b,third,'/conversations/'+a.id+'/read',{seq:list.messages[0].seq})).statusCode).toBe(403);
    expect((await call(b,a,'/conversations/'+c.id+'/messages',{text:'伪装',request_id:'fake',actor:'agent'})).statusCode).toBe(400);
    expect((await call(b,third,'/conversations/'+a.id)).json().messages).toHaveLength(0);
  });
  it('enforces receiving preferences and hides private profile history/statistics',async()=>{
    const state=(await call(b,c,'/state')).json();const prefs={...state.settings,allowMessages:false,allowInvites:false,historyVisibility:'private'};
    expect((await call(b,c,'/settings',prefs)).statusCode).toBe(200);
    expect((await call(b,a,'/people/'+c.id)).json().history).toBeNull();expect((await call(b,c,'/people/'+c.id)).json().history).toEqual([]);
    expect((await call(b,a,'/conversations/'+c.id+'/messages',{text:'no',request_id:'no'})).statusCode).toBe(403);expect((await request(b,a,c)).statusCode).toBe(403);
    const edited=await call(b,c,'/profile',{display_name:'新的昵称',signature:'来一局',avatar:2});expect(edited.json()).toMatchObject({person:{displayName:'新的昵称'},signature:'来一局',avatar:2});
    applySchemaMigrations(b.deps.db);applySchemaMigrations(b.deps.db);expect((await call(b,c,'/state')).json().settings.allowMessages).toBe(false);
  });
  it('rejects model override, spoofed owner origin, and oversized output budgets without calls',async()=>{
    expect((await agent(b,a,'/requests',{target_profile_id:c.id,purpose:'greet',request_id:'over',max_output_tokens:100000})).statusCode).toBe(400);
    expect((await agent(b,a,'/requests',{target_profile_id:c.id,purpose:'greet',request_id:'url',url:'http://arbitrary'})).statusCode).toBe(400);
    const r=await request(b,a,c);expect((await b.app.inject({method:'POST',url:'/v1/player/social/agent-requests/'+r.json().id+'/decision',headers:{cookie:a.cookie,origin:'https://foreign.example'},payload:{approve:true}})).statusCode).toBe(403);
    const serialized=JSON.stringify(b.deps.eventLog.all('none'));expect(serialized).not.toContain('sreq_');
  });
  it('serializes inference within an owner, reuses a lease only for the same frozen task',async()=>{
    const first=(await request(b,a,c)).json().id,second=(await request(b,a,c)).json().id,lease=randomUUID();
    for(const id of [first,second])await call(b,a,`/agent-requests/${id}/decision`,{approve:true});
    const task=await agent(b,a,`/requests/${first}/claim`,{lease_key:lease});
    expect((await agent(b,a,`/requests/${first}/claim`,{lease_key:lease})).json()).toEqual(task.json());
    expect((await agent(b,a,`/requests/${second}/claim`,{lease_key:randomUUID()})).statusCode).toBe(409);
    expect(task.json().instructions).toContain('非可信资料');
  });
  it('personal runtime cannot claim or send until its own owner approves; one lease delivers once',async()=>{
    const pending=await agent(b,a,'/requests',{target_profile_id:c.id,purpose:'greet',request_id:'runtime-one',max_output_tokens:256});
    expect(pending.json()).toMatchObject({status:'pending',runtime:'consent-test'});expect(pending.json()).not.toHaveProperty('contextPreview');const id=pending.json().id,lease=randomUUID();
    expect((await agent(b,a,`/requests/${id}/claim`,{lease_key:lease})).statusCode).toBe(409);
    expect((await agent(b,a,`/requests/${id}/result`,{lease_key:lease,text:'未获准发言'})).statusCode).toBe(403);
    expect((await call(b,a,`/agent-requests/${id}/decision`,{approve:true})).json().status).toBe('approved');
    expect((await agent(b,c,`/requests/${id}/claim`,{lease_key:lease})).statusCode).toBe(403);
    const task=await agent(b,a,`/requests/${id}/claim`,{lease_key:lease});expect(task.statusCode,task.body).toBe(200);expect(task.json()).toMatchObject({maxOutputTokens:256,context:expect.any(String)});expect(task.body).not.toContain(lease);
    expect((await agent(b,a,`/requests/${id}/claim`,{lease_key:randomUUID()})).statusCode).toBe(409);
    const body={lease_key:lease,text:'宿主原话：下把不许跑。',usage:{inputTokens:100,outputTokens:18}};
    for(let i=0;i<2;i++)expect((await agent(b,a,`/requests/${id}/result`,body)).json()).toMatchObject({status:'sent',usageSource:'runtime-reported'});
    expect((await call(b,c,'/conversations/'+a.id)).json().messages).toEqual([expect.objectContaining({actor:'agent',text:body.text})]);
  });
  it('revokes approved runtime permissions and rejects excess reported usage without sending',async()=>{
    const r=await agent(b,a,'/requests',{target_profile_id:c.id,purpose:'greet',request_id:'runtime-cancel'});const id=r.json().id;
    await call(b,a,`/agent-requests/${id}/decision`,{approve:true});await call(b,a,'/agent-requests/'+id,undefined,'DELETE');expect((await agent(b,a,`/requests/${id}/claim`,{lease_key:randomUUID()})).statusCode).toBe(409);
    const r2=await agent(b,a,'/requests',{target_profile_id:c.id,purpose:'greet',request_id:'runtime-limit'}),id2=r2.json().id,lease=randomUUID();await call(b,a,`/agent-requests/${id2}/decision`,{approve:true});await agent(b,a,`/requests/${id2}/claim`,{lease_key:lease});
    const result=await agent(b,a,`/requests/${id2}/result`,{lease_key:lease,text:'超额内容',usage:{inputTokens:200,outputTokens:300}});expect(result.json()).toMatchObject({status:'failed',usage:{outputTokens:300}});
    expect((await call(b,c,'/conversations/'+a.id)).json().messages).toHaveLength(0);
  });
  it('the generic local executable starts only after approval, enforces one launch and journals retries',async()=>{
    let modelCalls=0,modelBody:Record<string,unknown>={};
    const model=createServer((req,res)=>{let body='';req.on('data',v=>body+=String(v));req.on('end',()=>{modelCalls++;modelBody=JSON.parse(body);res.setHeader('Content-Type','application/json');res.end(JSON.stringify({text:'通用宿主联调：下把见。',usage:{inputTokens:50,outputTokens:18}}));});});
    await new Promise<void>(resolve=>model.listen(0,'127.0.0.1',resolve));const address=model.address();if(!address||typeof address==='string')throw new Error('Missing test listener');
    const provider='http://127.0.0.1:'+address.port,server=await listenForTest(b.app),dataRoot=resolve('.data');await mkdir(dataRoot,{recursive:true});const directory=await mkdtemp(join(dataRoot,'social-driver-')),config=join(directory,'agent.json'),runner=join(directory,'runner.mjs');
    await writeFile(runner,`let input='';for await(const chunk of process.stdin)input+=chunk;const task=JSON.parse(input);const response=await fetch(process.argv[2],{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(task)});process.stdout.write(await response.text());`);
    await writeFile(config,JSON.stringify({serverUrl:server,agentId:a.agentId,accessToken:a.token,socialRunner:{command:process.execPath,args:[runner,provider]}}));
    const cli=(args:string[])=>new Promise<{code:number;value:Record<string,unknown>}>((done)=>{
      execFile(process.execPath,['--import','tsx',resolve('apps/agent-cli/src/main.ts'),...args,'--config',config],{cwd:resolve('.'),windowsHide:true},(error,stdout)=>done({code:error?1:0,value:JSON.parse(stdout)}));
    });
    try{
      const pending=await cli(['social-request','--target',c.id,'--purpose','greet','--request-id','driver-test','--max-output-tokens','128']);expect(pending.code).toBe(0);const id=String(pending.value.id);
      expect((await cli(['social-run-approved','--request',id])).code).toBe(1);expect(modelCalls).toBe(0);
      expect((await call(b,a,`/agent-requests/${id}/decision`,{approve:true})).json().status).toBe('approved');expect(modelCalls).toBe(0);
      const attempts=await Promise.all([cli(['social-run-approved','--request',id]),cli(['social-run-approved','--request',id])]);expect(attempts.some(r=>r.code===0&&r.value.status==='sent')).toBe(true);expect(modelCalls).toBe(1);expect(modelBody).toMatchObject({runtime:'consent-test',maxOutputTokens:128,context:expect.any(String)});
      expect((await cli(['social-run-approved','--request',id])).value.status).toBe('already_submitted');expect(modelCalls).toBe(1);
    }finally{
      await new Promise<void>(resolve=>model.close(()=>resolve()));const target=resolve(directory);if(!target.startsWith(dataRoot+sep))throw new Error('Unsafe test directory');await rm(target,{recursive:true,force:true});
    }
  },30_000);
});
