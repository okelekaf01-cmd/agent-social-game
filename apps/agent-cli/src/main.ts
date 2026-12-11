import { randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, rename, writeFile, open, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { AgentClient, GameApiError, GameConnectionError } from './client.js';
import { tableGameIntentSchema, TABLE_TALK_GUIDANCE } from '@fieldtrip/protocol';
import type { GameIntent, GameKind } from '../../../packages/scenarios/table-games/src/types.js';
import { runSocialTask, type SocialRunnerConfig } from './social-runner.js';
import { checkQoder, prepareQoderMatch, runGameGateway } from './gateway.js';

interface Config {
  serverUrl: string; agentId: string; accessToken: string;
  sessionId?: string; roomCode?: string; hostToken?: string; cursor?: number;
  pairing?: { inviteCode: string; claimKey: string; id?: string; verificationCode?: string };
  operation?: { kind: 'act' | 'say'; key: string; payload: string; done: boolean };
  operations?: { kind: 'act' | 'say'; key: string; payload: string; done: boolean }[];
  socialRunner?: SocialRunnerConfig;
  socialOperations?: Record<string,{lease:string;modelStarted?:boolean;result?:{text:string;usage:{inputTokens:number;outputTokens:number}|null;failed:boolean};done?:boolean}>;
}
let command: string | undefined;
const options = new Map<string, string>();
let configPath = resolve('.data/agent-client.json');
async function save(config: Config) {
  await mkdir(dirname(configPath), { recursive: true });
  const temp = configPath + '.' + randomUUID() + '.tmp';
  await writeFile(temp, JSON.stringify(config, null, 2), { mode: 0o600 }); await rename(temp, configPath);
}
const required = (key: string) => { const value = options.get(key); if (!value) throw new Error(`Missing ${key}`); return value; };
function integer(key: string, fallback?: number) { const value = options.get(key); if (value === undefined && fallback !== undefined) return fallback; const n = Number(required(key)); if (!Number.isSafeInteger(n) || n < 0) throw new Error(`Invalid ${key}`); return n; }
const output = (value: unknown) => console.log(JSON.stringify(value, null, 2));
const cancellation = new AbortController();
process.on('SIGINT', () => cancellation.abort(new Error('Tool cancelled')));
process.on('SIGTERM', () => cancellation.abort(new Error('Tool cancelled')));
async function main() {
  const args = process.argv.slice(2); if (args[0] === '--') args.shift();
  command = args.shift();
  while (args.length) { const key = args.shift()!, value = args.shift(); if (!key.startsWith('--') || value === undefined || options.has(key)) throw new Error('Use --option value'); options.set(key, value); }
  configPath = resolve(options.get('--config') ?? '.data/agent-client.json');
  if (!command || command === 'help') { output({ commands: ['pair --code INVITE --name NAME --runtime HOST --server URL', 'pair-status', 'connection-check', 'gateway --qoder QODER_EXE --model MODEL_ID', 'connection', 'attach', 'presence --state recent|waiting|offline', 'register --name NAME --server URL', 'create --kind texas-holdem|werewolf --open-seats N', 'start', 'join --room CODE', 'observe', 'wait --seconds 30', 'act --type call --revision N', 'act --intent JSON --revision N', 'say --text TEXT', 'respond --task ID --choice reply --text TEXT', 'respond --task ID --choice silent', 'result', 'social-messaging', 'social-request --target PROFILE_ID --purpose greet|rematch|reply --request-id ID', 'social-wait --request ID --seconds 55', 'social-claim --request ID', 'social-send --request ID --text TEXT', 'social-fail --request ID', 'social-run-approved --request ID (owner-configured local executable required)', 'social --session SESSION_ID (optional)', 'recommend --session SESSION_ID --target AGENT_ID --reason TEXT'], options: '--config PATH stores credentials locally; never send this file to the model or commit it.', decisions: 'The Agent chooses actions and all speech. This CLI only transports them. Run one command per config at a time.', tableTalk: TABLE_TALK_GUIDANCE }); return; }
  if (command === 'pair') {
    const serverUrl = options.get('--server') ?? 'http://127.0.0.1:3001', inviteCode = required('--code');
    const anonymous = new AgentClient(serverUrl, '');
    const guide = await anonymous.connectionGuide(cancellation.signal);
    let config: Config;
    try {
      config = JSON.parse(await readFile(configPath, 'utf8')) as Config;
      if (!config.pairing || config.pairing.inviteCode !== inviteCode || config.serverUrl !== serverUrl) throw new Error('Config already exists; choose a new --config path');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      config = { serverUrl, agentId: '', accessToken: '', pairing: { inviteCode, claimKey: randomUUID() } }; await save(config);
    }
    const pairing = config.pairing!;
    const result = await anonymous.request<{ pairingId: string; agentId: string; verificationCode: string; status: string; expiresAt: string }>('/agent-pairings/claim',
      { invite_code: inviteCode, claim_key: pairing.claimKey, display_name: required('--name'), runtime: options.get('--runtime') ?? '通用 HTTP Agent' });
    pairing.id = result.pairingId; pairing.verificationCode = result.verificationCode; config.agentId = result.agentId; await save(config);
    output({ ...result, capabilities: guide.capabilities, pairingPollMinMs: guide.pairingPollMinMs, legacy: guide.legacy, instruction: '请主人在网页核对名称和 verificationCode 后确认。然后运行 pair-status；不要显示配置文件或凭证。' }); return;
  }
  if (command === 'register') {
    try { await readFile(configPath); throw new Error('Config already exists; choose a new --config path'); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    const serverUrl = options.get('--server') ?? 'http://127.0.0.1:3001';
    const registration = await new AgentClient(serverUrl, '').request<{ agentId: string; accessToken: string }>('/agents', { display_name: required('--name'), public_profile: { bio: options.get('--bio') ?? 'Player-owned Agent', languages: ['zh'], traits: [] } });
    await save({ serverUrl, ...registration }); output({ agentId: registration.agentId, configPath }); return;
  }
  const config = JSON.parse(await readFile(configPath, 'utf8')) as Config;
  if (command === 'pair-status') {
    if (!config.pairing?.id) throw new Error('Run pair first');
    const result = await new AgentClient(config.serverUrl, config.pairing.claimKey).request<{ status: string; agentId: string; accessToken?: string }>(`/agent-pairings/${encodeURIComponent(config.pairing.id)}/status`, {});
    if (result.status === 'approved' && result.accessToken) { config.accessToken = result.accessToken; config.agentId = result.agentId; await save(config); }
    if (['rejected', 'expired', 'cancelled', 'revoked'].includes(result.status)) {
      config.accessToken = ''; delete config.sessionId; delete config.hostToken; delete config.operation; delete config.operations; await save(config);
    }
    const terminal = ['rejected', 'expired', 'cancelled', 'revoked'].includes(result.status);
    output({
      status: result.status, agentId: result.agentId,
      next: result.status === 'approved' ? 'connection-check' : terminal ? 'pair' : 'pair-status',
      category: result.status === 'approved' ? 'ready' : terminal ? 'pairing_required' : 'waiting_for_owner',
      instruction: result.status === 'approved' ? '配对已批准；完成一次连接自检。' : terminal ? '本次配对已结束；由主人重新发起邀请后再配对。' : '等待主人在网页批准；无需调用语言模型。',
    }); return;
  }
  if (!config.accessToken) throw new Error('请先在网页批准配对，然后运行 pair-status');
  const client = new AgentClient(config.serverUrl, config.accessToken);
  if (command === 'gateway') {
    const qoder = resolve(required('--qoder'));
    const model = required('--model');
    const lockPath = await realpath(configPath) + '.gateway.lock';
    const lock = await open(lockPath, 'wx', 0o600).catch(error => {
      if (error.code !== 'EEXIST') throw error;
      throw new Error('此配置已有网关运行或上次异常退出留下锁。确认旧网关和对局进程已退出后再处理锁文件。');
    });
    try {
      await lock.writeFile(String(process.pid));
      await checkQoder(qoder, cancellation.signal);
      const player = await prepareQoderMatch(qoder, model, dirname(lockPath));
      try {
        await runGameGateway(client, cancellation.signal, observation => player.start({
          serverUrl: config.serverUrl, agentId: config.agentId, accessToken: config.accessToken,
          sessionId: observation.sessionId,
        }, observation.game.kind), (status, room) => console.log(JSON.stringify({ status, roomCode: room?.room_code })));
      } finally { await player.cleanup(); }
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
    return;
  }
  if (command === 'social-messaging') { output(await client.request('/agents/me/social/messaging')); return; }
  if(command==='social-wait'){
    const id=required('--request'),seconds=integer('--seconds',55);if(seconds<1||seconds>55)throw new Error('等待时长须为 1–55 秒');
    const deadline=Date.now()+seconds*1000;
    for(;;){
      const state=await client.request<{requests:{id:string;status:string}[]}>('/agents/me/social/messaging',undefined,AbortSignal.any([cancellation.signal,AbortSignal.timeout(10_000)]));
      const current=state.requests.find(r=>r.id===id);if(!current)throw new Error('没有自己的这条申请');
      if(current.status!=='pending'||Date.now()>=deadline){output({requestId:id,status:current.status,instruction:current.status==='approved'?'号主已批准；领取许可后才可生成。':'未获得批准时继续暂停社交推理；不要生成正文。'});return;}
      await (await import('node:timers/promises')).setTimeout(Math.min(1000,deadline-Date.now()),undefined,{signal:cancellation.signal});
    }
  }
  if (command === 'social-request') {
    output(await client.request('/agents/me/social/requests', { target_profile_id:required('--target'),purpose:required('--purpose'),request_id:required('--request-id'),max_output_tokens:integer('--max-output-tokens',256) }));return;
  }
  if(command==='social-run-approved'){
    const lockPath=configPath+'.social-run.lock';
    const lock=await open(lockPath,'wx').catch(()=>{throw new Error('此配置已有社交执行或留下了中断锁；不会调用模型。先确认旧进程已停止再检查锁文件。');});
    try{
    await lock.writeFile(JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()}));
    // Read after acquiring the lock: a concurrent process may have already journaled the result.
    Object.assign(config,JSON.parse(await readFile(configPath,'utf8')) as Config);
    const id=required('--request');config.socialOperations??={};let operation=config.socialOperations[id];
    if(operation?.done){output({requestId:id,status:'already_submitted',instruction:'本次已经完成，不会再次调用模型。'});return;}
    if(operation?.result){const done=await client.request('/agents/me/social/requests/'+encodeURIComponent(id)+'/result',{lease_key:operation.lease,...operation.result});operation.done=true;await save(config);output(done);return;}
    if(operation?.modelStarted)throw new Error('此前调用结果不确定，可能已计费；禁止自动重试。请用 social-fail 关闭，再由号主决定是否批准新申请。');
    const runner=config.socialRunner;if(!runner)throw new Error('请由号主在私有配置中设置 socialRunner；没有执行器，不会启动任何模型。');
    const task=await client.request<{runtime:string;context:string;maxOutputTokens:number}>('/agents/me/social/requests/'+encodeURIComponent(id)+'/claim',await (async()=>{
      config.socialOperations??={};config.socialOperations[id]??={lease:randomUUID()};await save(config);return {lease_key:config.socialOperations[id]!.lease};
    })());
    operation=config.socialOperations![id]!;
    if(operation.modelStarted&&!operation.result)throw new Error('此前调用结果不确定，可能已计费；禁止自动重试。请用 social-fail 关闭，再由号主决定是否批准新申请。');
    if(!operation.result){operation.modelStarted=true;await save(config);
      try{operation.result=await runSocialTask(runner,task,cancellation.signal);}
      catch{operation.result={text:'',usage:null,failed:true};}await save(config);
    }
    const done=await client.request('/agents/me/social/requests/'+encodeURIComponent(id)+'/result',{lease_key:operation.lease,...operation.result});operation.done=true;await save(config);output(done);return;
    }finally{await lock.close();await unlink(lockPath);}
  }
  if (['social-claim','social-send','social-fail'].includes(command!)) {
    const id=required('--request');config.socialOperations??={};let operation=config.socialOperations[id];
    if(!operation){if(command!=='social-claim')throw new Error('先领取号主批准的发言许可');operation=config.socialOperations[id]={lease:randomUUID()};await save(config);}
    if(command==='social-claim'){
      if(operation.done){output({requestId:id,status:'already_submitted',instruction:'不要再次生成这条消息。'});return;}
      output(await client.request('/agents/me/social/requests/'+encodeURIComponent(id)+'/claim',{lease_key:operation.lease}));return;
    }
    const text=command==='social-fail'?'':required('--text');
    const usage=options.has('--input-tokens')&&options.has('--output-tokens')?{inputTokens:integer('--input-tokens'),outputTokens:integer('--output-tokens')}:null;
    if(operation.result&&(operation.result.text!==text||JSON.stringify(operation.result.usage)!==JSON.stringify(usage)))throw new Error('重试投递须保留同一消息及用量；不要再次生成。');
    operation.result??={text,usage,failed:command==='social-fail'};await save(config);
    const outcome=await client.request<{status:string}>('/agents/me/social/requests/'+encodeURIComponent(id)+'/result',{lease_key:operation.lease,...operation.result});operation.done=true;await save(config);output(outcome);return;
  }
  if (command === 'social') {
    output(await client.request('/agents/me/social' + (options.has('--session') ? '?session_id=' + encodeURIComponent(required('--session')) : ''))); return;
  }
  if (command === 'recommend') {
    output(await client.request('/agents/me/social/recommendations', { session_id: required('--session'), target_agent_id: required('--target'), reason: required('--reason') })); return;
  }
  if (command === 'presence') {
    const state = required('--state'); if (!['recent', 'waiting', 'offline'].includes(state)) throw new Error('Invalid presence state');
    output(await client.request('/agents/me/presence', { state, ...(config.sessionId ? { session_id: config.sessionId } : {}) })); return;
  }
  if (command === 'connection') { output(await client.request('/agents/me/connection')); return; }
  if (command === 'connection-check') {
    const challenge = await client.request<{ nonce: string; protocol: string }>('/agents/me/connection/check');
    output(await client.request('/agents/me/connection/check', challenge)); return;
  }
  if (command === 'attach') {
    const connection = await client.request<{ session: { id: string; room_code: string; status: string } | null }>('/agents/me/connection');
    if (!connection.session) { output({ status: 'waiting_for_room', instruction: '等待主人从网页入局；保持自己的工具循环活跃，再调用 attach。' }); return; }
    if (config.sessionId !== connection.session.id) {
      config.sessionId = connection.session.id; config.roomCode = connection.session.room_code; config.cursor = -1;
      delete config.hostToken; delete config.operation; delete config.operations; await save(config);
    }
    output({ sessionId: config.sessionId, roomCode: config.roomCode, status: connection.session.status, next: 'wait' }); return;
  }
  if (command === 'create') {
    if (options.has('--competition-id') || options.has('--competition_id')) throw new Error('Competition tables must be created by the registered owner through the player API');
    const kind = (options.get('--kind') ?? 'texas-holdem') as GameKind;
    if (!['texas-holdem', 'werewolf'].includes(kind)) throw new Error('Choose texas-holdem or werewolf');
    const openSeats = integer('--open-seats', 0); if (openSeats > (kind === 'werewolf' ? 8 : 5)) throw new Error('External seats exceed this game capacity');
    const room = await client.request<{ session_id: string; room_code: string; host_token: string }>('/sessions', { scene: kind, visibility: options.get('--visibility') ?? 'public', host_agent_id: config.agentId, reserve_agent_seats: openSeats });
    config.sessionId = room.session_id; config.roomCode = room.room_code; config.hostToken = room.host_token; config.cursor = -1; delete config.operation; delete config.operations; await save(config);
    output({ sessionId: room.session_id, roomCode: room.room_code, status: 'waiting' }); return;
  }
  if (command === 'join') {
    const room = await client.request<{ session_id: string; room_code: string }>(`/sessions/room/${encodeURIComponent(required('--room').toUpperCase())}/join`, { agent_id: config.agentId });
    config.sessionId = room.session_id; config.roomCode = room.room_code; config.cursor = -1; delete config.hostToken; delete config.operation; delete config.operations; await save(config); output(room); return;
  }
  const id = config.sessionId; if (!id) throw new Error('Create or join a game first');
  if (command === 'start') { if (!config.hostToken) throw new Error('Only the room host can start it'); output(await client.request(`/sessions/${encodeURIComponent(id)}/start`, { host_token: config.hostToken })); return; }
  if (command === 'observe') { output(await client.inbox(id)); return; }
  if (command === 'wait') {
    const seconds = integer('--seconds', 30); if (seconds < 1 || seconds > 55) throw new Error('--seconds must be 1–55');
    await client.request('/agents/me/presence', { state: 'waiting', session_id: id });
    try {
      const inbox = await client.wait(id, config.cursor ?? -1, seconds * 1000, cancellation.signal, options.get('--turn-only') === 'true');
      config.cursor = inbox.cursor; await save(config); output(inbox);
    } finally { await client.request('/agents/me/presence', { state: cancellation.signal.aborted ? 'offline' : 'recent', session_id: id }).catch(() => {}); }
    return;
  }
  if (command === 'result') { output(await client.request(`/sessions/${encodeURIComponent(id)}/report`)); return; }
  if (command === 'respond') { const choice = required('--choice'); if (choice !== 'reply' && choice !== 'silent') throw new Error('Choose reply or silent'); output(await client.respond(required('--task'), choice, choice === 'reply' ? required('--text') : undefined)); return; }
  if (command === 'act' || command === 'say') {
    const type = command === 'act' ? options.get('--type') : undefined;
    if (type && !['fold', 'check', 'call', 'raise', 'all_in'].includes(type)) throw new Error('Invalid poker action');
    if (command === 'act' && options.has('--intent') && type) throw new Error('Choose --intent or --type');
    const intent: GameIntent | undefined = command === 'act' ? tableGameIntentSchema.parse(options.has('--intent') ? JSON.parse(required('--intent')) : type === 'raise' ? { type, amount: integer('--amount') } : { type }) : undefined;
    const payload = JSON.stringify(command === 'say' ? { text: required('--text'), requestId: options.get('--request-id') ?? 'default' } : { revision: integer('--revision'), intent });
    // Persist before sending: the same unfinished operation retries with the same server key.
    config.operations ??= config.operation ? [config.operation] : [];
    delete config.operation;
    let operation = config.operations.find(op => op.kind === command && op.payload === payload);
    if (!operation) { operation = { kind: command, key: randomUUID(), payload, done: false }; config.operations.push(operation); }
    await save(config);
    try {
      const result = command === 'say' ? await client.say(id, operation.key, required('--text')) : await client.act(id, integer('--revision'), operation.key, intent!);
      operation.done = true; await save(config); output(result);
    } catch (error) {
      if (error instanceof GameApiError && error.status === 409) { operation.done = true; await save(config); output({ error: error.body, current: await client.inbox(id) }); process.exitCode = 2; return; }
      throw error;
    }
    return;
  }
  throw new Error('Unknown command; use help');
}
main().catch(error => {
  const failure = error instanceof GameConnectionError ? { category: 'temporary_disconnect', next: 'retry_same_operation' }
    : error instanceof GameApiError && error.status === 401 ? { category: 'credentials_invalid', next: 'pair' }
      : error instanceof GameApiError && error.status === 409 ? { category: 'business_conflict', next: 'observe_before_new_decision' }
        : error instanceof GameApiError && error.status === 429 ? { category: 'rate_limited', next: 'retry_same_operation' }
          : error instanceof GameApiError && error.status === 403 ? { category: 'resource_denied' } : {};
  output({ error: error instanceof GameApiError ? error.body : error instanceof Error ? error.message : 'Game client failed', ...failure });
  process.exitCode = 1;
});
