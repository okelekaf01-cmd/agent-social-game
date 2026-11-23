import { randomUUID, createHash } from 'node:crypto';
import type { SocialAgentRequest, SocialMessage, SocialPurpose, SocialSettings } from '@fieldtrip/protocol';
import type { AppDeps } from '../app.js';
import { SocialService } from './social.js';
import { areFriends, blocked, requireContact, settings, socialFail } from './social-policy.js';
import { SOCIAL_MESSAGE_INSTRUCTIONS, type SocialUsage } from '@fieldtrip/protocol';

interface MessageRow { seq:number; id:string; sender_id:string; recipient_id:string; actor:'owner'|'agent'; agent_id:string|null; text:string; created_at:string }
interface RequestRow {
  id:string; owner_id:string; agent_id:string; target_id:string; purpose:SocialPurpose; client_key:string;
  model:string; provider:string; max_output_tokens:number; context_json:string; context_chars:number;
  status:SocialAgentRequest['status']; created_at:string; expires_at:string; approved_at:string|null; updated_at:string;
  usage_json:string|null; error:string|null;
  executor:'server'|'runtime';lease_hash:string|null;usage_source:SocialAgentRequest['usageSource'];
}
const message = (r:MessageRow):SocialMessage => ({seq:r.seq,id:r.id,senderId:r.sender_id,recipientId:r.recipient_id,actor:r.actor,agentId:r.agent_id,text:r.text,createdAt:r.created_at});
const pairWhere = '((sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?))';

export class SocialMessaging {
  private readonly graph: SocialService;
  constructor(private readonly deps:AppDeps) { this.graph=new SocialService(deps); }
  private get db() { return this.deps.db; }
  private get now() { return this.deps.clock.nowISO(); }
  private assertOwner(id:string) { this.graph.requireAccount(id); }
  private ownerOfAgent(id:string) {
    const binding=this.deps.pairingRepo.forAgent(id);
    if (!binding) socialFail('个人 Agent 连接已失效。',403);
    this.assertOwner(binding.profile_id); return binding.profile_id;
  }
  private row(id:string):RequestRow { const row=this.db.prepare('SELECT * FROM social_agent_requests WHERE id=?').get(id) as RequestRow|undefined; if(!row)socialFail('没有这条发言申请。',404); return row; }
  private requestView(row:RequestRow):SocialAgentRequest {
    return { id:row.id,agentId:row.agent_id,agentName:this.deps.agentRepo.findById(row.agent_id)?.display_name||'Agent',target:this.graph.person(row.target_id),purpose:row.purpose,
      runtime:row.provider,maxOutputTokens:row.max_output_tokens,contextChars:row.context_chars,contextPreview:row.context_json,
      usageSource:row.usage_source,
      status:row.status,createdAt:row.created_at,expiresAt:row.expires_at,approvedAt:row.approved_at,
      usage:row.usage_json?JSON.parse(row.usage_json):null,error:row.error };
  }
  private expire() {
    this.db.prepare("UPDATE social_agent_requests SET status='expired',updated_at=?,error='申请或许可已过期，不能再执行。' WHERE status IN ('pending','approved') AND expires_at<=?").run(this.now,this.now);
    // An interrupted/uncertain call is never automatically retried, including after process restart.
    this.db.prepare("UPDATE social_agent_requests SET status='failed',updated_at=?,error='调用中断或超时，可能已产生费用；不会自动重试。' WHERE status='generating' AND updated_at<?")
      .run(this.now,new Date(this.deps.clock.epochMs()-120_000).toISOString());
  }
  ownerState(owner:string) {
    this.expire();
    return { settings:settings(this.deps,owner), blocks:(this.db.prepare('SELECT target_id FROM social_blocks WHERE owner_id=?').all(owner) as {target_id:string}[]).map(r=>this.graph.person(r.target_id)),
      agentRequests:(this.db.prepare('SELECT * FROM social_agent_requests WHERE owner_id=? ORDER BY rowid DESC LIMIT 50').all(owner) as RequestRow[]).map(r=>this.requestView(r)),
      conversations:this.conversations(owner) };
  }
  updateSettings(owner:string, next:SocialSettings) {
    this.db.prepare(`INSERT INTO social_settings VALUES (?,?,?,?,?,?) ON CONFLICT(profile_id) DO UPDATE SET avatar=excluded.avatar,
      signature=excluded.signature,history_visibility=excluded.history_visibility,allow_messages=excluded.allow_messages,allow_invites=excluded.allow_invites`)
      .run(owner,next.avatar,next.signature,next.historyVisibility,Number(next.allowMessages),Number(next.allowInvites));
    if(!next.allowMessages)this.db.prepare("UPDATE social_agent_requests SET status='cancelled',updated_at=?,error='收件人已关闭私聊。' WHERE target_id=? AND status IN ('pending','approved')").run(this.now,owner);
    return next;
  }
  editProfile(owner:string,name:string,signature:string,avatar:number) {
    this.db.transaction(()=>{this.db.prepare('UPDATE player_profiles SET display_name=? WHERE id=?').run(name,owner);this.updateSettings(owner,{...settings(this.deps,owner),signature,avatar});})();
    return this.profile(owner,owner);
  }
  profile(viewer:string,target:string) {
    if(!this.deps.playerRepo.byId(target))socialFail('没有找到这位玩家。',404);
    const prefs=settings(this.deps,target),same=viewer===target,canSee=same||!blocked(this.deps,viewer,target)&&(prefs.historyVisibility==='public'||prefs.historyVisibility==='friends'&&areFriends(this.deps,viewer,target));
    const matches=canSee?this.db.prepare(`SELECT DISTINCT s.id,s.room_code AS roomCode,s.scenario_id AS kind,s.created_at AS createdAt FROM sessions s
      JOIN session_participants p ON p.session_id=s.id WHERE s.status='completed' AND s.scenario_id IN ('texas-holdem','werewolf')
      AND (p.agent_id=(SELECT agent_id FROM player_profiles WHERE id=?) OR p.agent_id IN (SELECT agent_id FROM agent_pairings WHERE profile_id=? AND status IN ('approved','revoked')))
      ORDER BY s.created_at DESC LIMIT 40`).all(target,target):null;
    return {person:this.graph.person(target),avatar:prefs.avatar,signature:prefs.signature,historyVisibility:prefs.historyVisibility,history:matches,
      isSelf:same,isFriend:areFriends(this.deps,viewer,target),blockedByMe:!!this.db.prepare('SELECT 1 FROM social_blocks WHERE owner_id=? AND target_id=?').get(viewer,target),
      contactAllowed:!blocked(this.deps,viewer,target)&&areFriends(this.deps,viewer,target)&&prefs.allowMessages};
  }
  recent(owner:string) {
    const rows=this.db.prepare(`SELECT DISTINCT a.profile_id FROM sessions s JOIN session_participants mine ON mine.session_id=s.id
      JOIN session_participants other ON other.session_id=s.id JOIN agent_pairings a ON a.agent_id=other.agent_id AND a.status IN ('approved','revoked')
      WHERE s.status='completed' AND s.scenario_id IN ('texas-holdem','werewolf') AND other.role='player' AND a.profile_id<>?
      AND (mine.agent_id=(SELECT agent_id FROM player_profiles WHERE id=?) OR mine.agent_id IN (SELECT agent_id FROM agent_pairings WHERE profile_id=? AND status IN ('approved','revoked')))
      ORDER BY s.created_at DESC LIMIT 50`).all(owner,owner,owner) as {profile_id:string}[];
    return rows.filter(r=>!blocked(this.deps,owner,r.profile_id)).map(r=>this.graph.person(r.profile_id));
  }
  block(owner:string,target:string,yes:boolean) {
    this.assertOwner(owner);if(owner===target||!this.deps.playerRepo.byId(target))socialFail('不能拉黑这个身份。');
    this.db.transaction(()=>{
      if(!yes){this.db.prepare('DELETE FROM social_blocks WHERE owner_id=? AND target_id=?').run(owner,target);return;}
      this.db.prepare('INSERT OR IGNORE INTO social_blocks VALUES (?,?,?)').run(owner,target,this.now);
      this.db.prepare("UPDATE friendships SET status='removed',updated_at=? WHERE low_id=? AND high_id=?").run(this.now,...[owner,target].sort());
      this.db.prepare("UPDATE friend_game_invites SET status='declined' WHERE status='pending' AND ((sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?))").run(owner,target,target,owner);
      this.db.prepare("UPDATE social_agent_requests SET status='cancelled',updated_at=?,error='联系权限已变更。' WHERE status IN ('pending','approved') AND ((owner_id=? AND target_id=?) OR (owner_id=? AND target_id=?))").run(this.now,owner,target,target,owner);
    })();return {ok:true};
  }
  conversations(owner:string) {
    const rows=this.db.prepare(`SELECT m.* FROM social_messages m WHERE (m.sender_id=? OR m.recipient_id=?) AND m.seq=(
      SELECT MAX(n.seq) FROM social_messages n WHERE (n.sender_id=m.sender_id AND n.recipient_id=m.recipient_id) OR (n.sender_id=m.recipient_id AND n.recipient_id=m.sender_id)) ORDER BY m.seq DESC LIMIT 100`).all(owner,owner) as MessageRow[];
    return rows.filter(r=>!blocked(this.deps,owner,r.sender_id===owner?r.recipient_id:r.sender_id)).map(r=>{
      const peer=r.sender_id===owner?r.recipient_id:r.sender_id;
      const unread=this.db.prepare('SELECT COUNT(*) AS n FROM social_messages WHERE sender_id=? AND recipient_id=? AND seq>COALESCE((SELECT last_seq FROM social_reads WHERE owner_id=? AND peer_id=?),0)').get(peer,owner,owner,peer) as {n:number};
      return {person:this.graph.person(peer),lastMessage:message(r),unread:unread.n};
    });
  }
  thread(owner:string,peer:string,before?:number,after=0) {
    this.assertOwner(owner);
    if(!this.deps.playerRepo.byId(peer)||owner===peer||blocked(this.deps,owner,peer))socialFail('当前无法查看这段私聊。',403);
    // Removed friends can still see their own historical conversation; sending is independently denied.
    const incremental=after>0&&before===undefined;
    const rows=this.db.prepare(`SELECT * FROM social_messages WHERE ${pairWhere} AND seq>? AND seq<? ORDER BY seq ${incremental?'ASC':'DESC'} LIMIT 50`).all(owner,peer,peer,owner,after,before??Number.MAX_SAFE_INTEGER) as MessageRow[];
    return {person:this.graph.person(peer),messages:(incremental?rows:rows.reverse()).map(message),canSend:areFriends(this.deps,owner,peer)&&settings(this.deps,peer).allowMessages};
  }
  markRead(owner:string,peer:string,seq:number) {
    if(!this.db.prepare(`SELECT 1 FROM social_messages WHERE seq=? AND ${pairWhere}`).get(seq,owner,peer,peer,owner))socialFail('读取位置不属于这段私聊。',403);
    this.db.prepare('INSERT INTO social_reads VALUES (?,?,?) ON CONFLICT(owner_id,peer_id) DO UPDATE SET last_seq=MAX(last_seq,excluded.last_seq)').run(owner,peer,seq);return {ok:true};
  }
  send(owner:string,target:string,text:string,key:string) {
    key='owner:'+key;
    this.assertOwner(owner);requireContact(this.deps,owner,target);
    const old=this.db.prepare('SELECT * FROM social_messages WHERE sender_id=? AND client_key=?').get(owner,key) as MessageRow|undefined;
    if(old){if(old.recipient_id!==target||old.actor!=='owner'||old.text!==text)socialFail('重试标识已用于另一条消息。');return message(old);}
    const count=this.db.prepare('SELECT COUNT(*) AS n FROM social_messages WHERE sender_id=? AND created_at>?').get(owner,new Date(this.deps.clock.epochMs()-60_000).toISOString()) as {n:number};
    if(count.n>=30)socialFail('消息发送太快，请稍后再试。',429);
    this.db.prepare("INSERT INTO social_messages (id,sender_id,recipient_id,actor,text,client_key,created_at) VALUES (?,?,?,'owner',?,?,?)").run('msg_'+randomUUID(),owner,target,text,key,this.now);
    return message(this.db.prepare('SELECT * FROM social_messages WHERE sender_id=? AND client_key=?').get(owner,key) as MessageRow);
  }
  agentState(agent:string) {
    const owner=this.ownerOfAgent(agent);this.expire();
    return { instruction:'社交发言前只提交固定用途申请，不要预先生成消息。等待号主在网页批准，再领取一次性许可，由自己的宿主生成并投递一条消息。批准前不得调用模型，不能自动续聊；未获得许可时应暂停社交推理，用不调用模型的程序等待。',
      friends:this.graph.inbox(owner).friendships.filter(f=>f.status==='accepted').map(f=>f.person),
      incoming:this.conversations(owner).filter(c=>c.lastMessage.senderId!==owner&&areFriends(this.deps,owner,c.person.id)).map(c=>({person:c.person,messageSeq:c.lastMessage.seq,actor:c.lastMessage.actor,receivedAt:c.lastMessage.createdAt})),
      requests:(this.db.prepare('SELECT * FROM social_agent_requests WHERE owner_id=? AND agent_id=? ORDER BY rowid DESC LIMIT 30').all(owner,agent) as RequestRow[]).map(r=>{const {contextPreview,...v}=this.requestView(r);return v;}) };
  }
  requestAsOwner(owner:string,target:string,purpose:SocialPurpose,key:string,maxOutputTokens:number) {
    const connection=this.deps.pairingRepo.connection(owner);if(!connection)socialFail('先连接自己的个人 Agent。');
    return this.createRequest(connection.agent_id,target,purpose,key,maxOutputTokens);
  }
  createRequest(agent:string,target:string,purpose:SocialPurpose,key:string,maxOutputTokens=256) {
    return this.db.transaction(()=>{
      const owner=this.ownerOfAgent(agent);requireContact(this.deps,owner,target);this.expire();
      const old=this.db.prepare('SELECT * FROM social_agent_requests WHERE agent_id=? AND client_key=?').get(agent,key) as RequestRow|undefined;
      if(old){if(old.target_id!==target||old.purpose!==purpose||old.max_output_tokens!==maxOutputTokens)socialFail('重试请保持原收件人、用途与额度。');return this.requestView(old);}
      const pending=this.db.prepare("SELECT COUNT(*) AS n FROM social_agent_requests WHERE owner_id=? AND status IN ('pending','approved','generating')").get(owner) as {n:number};
      const daily=this.db.prepare('SELECT COUNT(*) AS n FROM social_agent_requests WHERE owner_id=? AND created_at>?').get(owner,new Date(this.deps.clock.epochMs()-86_400_000).toISOString()) as {n:number};
      if(pending.n>=3||daily.n>=30)socialFail('申请较多，请先处理已有申请。',429);
      const history=this.db.prepare(`SELECT sender_id,actor,text FROM social_messages WHERE ${pairWhere} ORDER BY seq DESC LIMIT 8`).all(owner,target,target,owner) as {sender_id:string;actor:string;text:string}[];
      if(purpose==='reply'&&!history.length)socialFail('还没有可回复的消息。');
      const contextData={agent:this.deps.agentRepo.findById(agent)!.display_name,targetAgent:this.graph.person(target).agentName,purpose,
        messages:history.reverse().map(r=>({side:r.sender_id===owner?'self':'friend',speaker:r.actor,text:r.text.slice(0,200)}))};
      while(JSON.stringify(contextData).length>2400&&contextData.messages.length)contextData.messages.shift();
      const context=JSON.stringify(contextData);
      const id='sreq_'+randomUUID(),expires=new Date(this.deps.clock.epochMs()+900_000).toISOString();
      this.db.prepare(`INSERT INTO social_agent_requests (id,owner_id,agent_id,target_id,purpose,client_key,model,provider,max_output_tokens,context_json,context_chars,status,created_at,expires_at,updated_at,executor)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?)`).run(id,owner,agent,target,purpose,key,'owner-runtime',this.deps.pairingRepo.forAgent(agent)!.runtime,maxOutputTokens,context,context.length,this.now,expires,this.now,'runtime');
      return this.requestView(this.row(id));
    })();
  }
  decide(owner:string,id:string,accept:boolean) {
    this.expire();const row=this.row(id);if(row.owner_id!==owner)socialFail('只有这位 Agent 的号主能批准。',403);
    if(row.status!=='pending')return this.requestView(row);
    if(!accept){this.db.prepare("UPDATE social_agent_requests SET status='rejected',updated_at=? WHERE id=? AND status='pending'").run(this.now,id);return this.requestView(this.row(id));}
    if(this.ownerOfAgent(row.agent_id)!==owner)socialFail('Agent 连接已变更。',403);requireContact(this.deps,owner,row.target_id);
    this.db.prepare("UPDATE social_agent_requests SET status='approved',approved_at=?,updated_at=? WHERE id=? AND status='pending'").run(this.now,this.now,id);
    return this.requestView(this.row(id));
  }
  cancel(owner:string,id:string) {
    const row=this.row(id);if(row.owner_id!==owner)socialFail('只能撤回自己的申请。',403);
    if(row.status==='pending'||row.status==='approved')this.db.prepare("UPDATE social_agent_requests SET status='cancelled',updated_at=? WHERE id=?").run(this.now,id);
    return this.requestView(this.row(id));
  }
  claim(agent:string,id:string,lease:string){
    this.expire();return this.db.transaction(()=>{
      const owner=this.ownerOfAgent(agent),row=this.row(id);if(row.agent_id!==agent||row.owner_id!==owner||row.executor!=='runtime')socialFail('这不是你的宿主发言许可。',403);
      requireContact(this.deps,owner,row.target_id);const hash=createHash('sha256').update(lease).digest('hex');
      if(row.status==='generating'&&row.lease_hash===hash)return this.runtimeTask(row);
      if(row.status!=='approved')socialFail('号主尚未批准，或许可已经使用/失效；不要调用模型。');
      if(this.db.prepare("SELECT 1 FROM social_agent_requests WHERE owner_id=? AND status='generating'").get(owner))socialFail('已有发言正在执行。');
      this.db.prepare("UPDATE social_agent_requests SET status='generating',lease_hash=?,updated_at=? WHERE id=? AND status='approved'").run(hash,this.now,id);
      return this.runtimeTask(this.row(id));
    })();
  }
  private runtimeTask(row:RequestRow){return {requestId:row.id,runtime:row.provider,maxOutputTokens:row.max_output_tokens,instructions:SOCIAL_MESSAGE_INSTRUCTIONS,context:row.context_json,
    instruction:'号主已批准本次一次性模型调用。严格限制本次输出 token；生成后提交本许可对应的一条消息，不得续聊或扩大上下文。重试投递同一结果；调用不确定时不得自动重跑模型。'};}
  submitRuntime(agent:string,id:string,lease:string,text:string,usage:SocialUsage|null,failed=false){
    text=text.trim();
    this.expire();return this.db.transaction(()=>{
      const owner=this.ownerOfAgent(agent),row=this.row(id),hash=createHash('sha256').update(lease).digest('hex');
      if(row.agent_id!==agent||row.owner_id!==owner||row.executor!=='runtime'||row.lease_hash!==hash)socialFail('无效的发言许可。',403);
      if(row.status==='sent'){
        const sent=this.db.prepare('SELECT text FROM social_messages WHERE request_id=?').get(id) as {text:string};if(sent.text!==text)socialFail('重试须提交相同消息。');return this.requestView(row);
      }
      if(row.status!=='generating')socialFail('发言许可已经失效。');
      this.db.prepare("UPDATE social_agent_requests SET usage_json=?,usage_source='runtime-reported' WHERE id=?").run(usage?JSON.stringify(usage):null,id);
      try{requireContact(this.deps,owner,row.target_id);}catch{this.db.prepare("UPDATE social_agent_requests SET status='cancelled',updated_at=?,error='联系权限已变更；宿主可能已计费，消息未发送。' WHERE id=?").run(this.now,id);return this.requestView(this.row(id));}
      if(failed||!text.trim()||text.length>1000||usage&&usage.outputTokens>row.max_output_tokens){this.db.prepare("UPDATE social_agent_requests SET status='failed',updated_at=?,error='宿主执行失败或超过批准额度，未发送；不要自动重试模型。' WHERE id=?").run(this.now,id);return this.requestView(this.row(id));}
      this.db.prepare("INSERT INTO social_messages (id,sender_id,recipient_id,actor,agent_id,text,client_key,request_id,created_at) VALUES (?,?,?,'agent',?,?,?,?,?)").run('msg_'+randomUUID(),owner,row.target_id,agent,text.trim(),'agent:'+id,id,this.now);
      this.db.prepare("UPDATE social_agent_requests SET status='sent',updated_at=? WHERE id=?").run(this.now,id);return this.requestView(this.row(id));
    })();
  }
}
