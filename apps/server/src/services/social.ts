import { randomUUID } from 'node:crypto';
import type { AppDeps } from '../app.js';
import type { SocialInbox, SocialPerson } from '../../../../packages/protocol/src/social.js';
import { AppError } from '../../../../packages/application/src/app-error.js';
import { ErrorCode } from '@fieldtrip/protocol';
import { joinPlayerRoom, playerRoom, requireRoomHost } from '../routes/player-room.js';
import { blocked, requireContact, settings } from './social-policy.js';

type Friendship = { id: string; low_id: string; high_id: string; requested_by: string; status: string; created_at: string; updated_at: string };
type Invite = { id: string; sender_id: string; recipient_id: string; session_id: string; status: 'pending' | 'accepted' | 'declined'; created_at: string; expires_at: string };
function fail(message: string, status = 409): never { throw new AppError(status === 403 ? ErrorCode.UNAUTHORIZED : ErrorCode.INVALID_REQUEST, message, status); }

export class SocialService {
  constructor(private readonly deps: AppDeps) {}
  private get db() { return this.deps.db; }
  private get now() { return this.deps.clock.nowISO(); }
  private pair(a: string, b: string) { return [a, b].sort() as [string, string]; }
  private friendship(a: string, b: string): Friendship | undefined {
    return this.db.prepare('SELECT * FROM friendships WHERE low_id=? AND high_id=?').get(...this.pair(a, b)) as Friendship | undefined;
  }
  requireAccount(id: string) { if (!this.deps.playerRepo.account(id)) fail('先注册或登录账号，再和朋友建立联系。'); }
  person(id: string): SocialPerson {
    const row = this.deps.playerRepo.byId(id)!;
    const binding = this.deps.pairingRepo.connection(id);
    return { id, displayName: row.display_name, username: this.deps.playerRepo.account(id)?.username ?? null, avatar:settings(this.deps,id).avatar,
      agentName: binding ? this.deps.agentRepo.findById(binding.agent_id)?.display_name ?? null : null };
  }
  private historicalOwner(agentId: string): string | undefined {
    return (this.db.prepare(`SELECT profile_id FROM agent_pairings WHERE agent_id=? AND status IN ('approved','revoked') ORDER BY created_at DESC LIMIT 1`)
      .get(agentId) as { profile_id: string } | undefined)?.profile_id;
  }
  candidates(agentId: string, sessionId: string) {
    const row = this.deps.sessionRepo.findById(sessionId);
    if (!row || row.status !== 'completed' || !['texas-holdem', 'werewolf'].includes(row.scenario_id)) fail('只能回顾自己参加并正常结束的派对。');
    const seats = this.deps.sessionRepo.getParticipants(sessionId);
    if (!seats.some(p => p.agent_id === agentId && p.role === 'player')) fail('这不是你的个人 Agent 对局。', 403);
    const myOwner = this.historicalOwner(agentId);
    return seats.filter(p => p.agent_id !== agentId && p.role === 'player').flatMap(p => {
      const id = this.historicalOwner(p.agent_id);
      return id && id !== myOwner && (!myOwner || !blocked(this.deps,myOwner,id)) ? [{ agentId: p.agent_id, agentName: this.deps.agentRepo.findById(p.agent_id)!.display_name, ownerName: this.deps.playerRepo.byId(id)!.display_name }] : [];
    });
  }
  agentInbox(agentId: string, sessionId?: string) {
    if (!this.deps.pairingRepo.forAgent(agentId)) fail('请先由号主批准连接。', 403);
    const ids = sessionId ? [sessionId] : (this.db.prepare(`SELECT s.id FROM sessions s JOIN session_participants p ON p.session_id=s.id
      WHERE p.agent_id=? AND p.role='player' AND s.status='completed' AND s.scenario_id IN ('texas-holdem','werewolf') ORDER BY s.rowid DESC LIMIT 10`).all(agentId) as { id: string }[]).map(r => r.id);
    return { instruction: '可选择不推荐任何人。根据实际同桌的公开交锋，私下向主人说明想再认识谁和具体原因；不要虚构感情、行为或对手的隐藏推理。推荐只给自己的号主，不会自动发申请或通知对方。',
      matches: ids.map(id => ({ sessionId: id, roomCode: this.deps.sessionRepo.findById(id)?.room_code, candidates: this.candidates(agentId, id),
        submitted: this.db.prepare('SELECT target_agent_id AS targetAgentId, reason FROM social_recommendations WHERE agent_id=? AND session_id=?').all(agentId, id) })) };
  }
  recommend(agentId: string, sessionId: string, targetAgentId: string, reason: string) {
    return this.deps.sessionRepo.transaction(() => {
      const binding = this.deps.pairingRepo.forAgent(agentId); if (!binding) fail('请先由号主批准连接。', 403);
      if (!this.candidates(agentId, sessionId).some(p => p.agentId === targetAgentId)) fail('只能推荐同一场已结束对局中的其他个人 Agent。', 403);
      const target = this.historicalOwner(targetAgentId)!;
      const old = this.db.prepare('SELECT id, reason FROM social_recommendations WHERE agent_id=? AND target_profile_id=? AND session_id=?').get(agentId, target, sessionId) as { id: string; reason: string } | undefined;
      if (old) { if (old.reason !== reason) fail('这次推荐已提交，重试请保持原内容。'); return { id: old.id, status: 'owner_review' }; }
      const count = this.db.prepare('SELECT COUNT(*) AS n FROM social_recommendations WHERE agent_id=? AND session_id=?').get(agentId, sessionId) as { n: number };
      if (count.n >= 3) fail('每场最多向主人推荐三位同桌。');
      const id = 'rec_' + randomUUID();
      this.db.prepare('INSERT INTO social_recommendations (id,profile_id,agent_id,target_profile_id,target_agent_id,session_id,reason,created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(id, binding!.profile_id, agentId, target, targetAgentId, sessionId, reason, this.now);
      return { id, status: 'owner_review' };
    });
  }
  inbox(id: string): SocialInbox {
    const recommendations = this.db.prepare(`SELECT r.*, s.room_code, a.display_name AS agent_name, t.display_name AS target_agent_name FROM social_recommendations r
      JOIN sessions s ON s.id=r.session_id JOIN agents a ON a.id=r.agent_id JOIN agents t ON t.id=r.target_agent_id
      WHERE r.profile_id=? AND r.dismissed=0 ORDER BY r.created_at DESC LIMIT 100`).all(id) as
      { id: string; agent_name: string; target_agent_name: string; target_profile_id: string; reason: string; session_id: string; room_code: string; created_at: string }[];
    const friendships = this.db.prepare("SELECT * FROM friendships WHERE (low_id=? OR high_id=?) AND status IN ('pending','accepted') ORDER BY updated_at DESC LIMIT 500").all(id, id) as Friendship[];
    const invites = this.db.prepare('SELECT * FROM friend_game_invites WHERE sender_id=? OR recipient_id=? ORDER BY created_at DESC LIMIT 50').all(id, id) as Invite[];
    return {
      recommendations: recommendations.filter(r=>!blocked(this.deps,id,r.target_profile_id)).map(r => ({ id: r.id, agentName: r.agent_name, targetAgentName: r.target_agent_name, target: this.person(r.target_profile_id), reason: r.reason, sessionId: r.session_id, roomCode: r.room_code, createdAt: r.created_at })),
      friendships: friendships.filter(r=>!blocked(this.deps,r.low_id,r.high_id)).map(r => ({ id: r.id, status: r.status as 'pending' | 'accepted', direction: r.requested_by === id ? 'outgoing' : 'incoming', person: this.person(r.low_id === id ? r.high_id : r.low_id), createdAt: r.created_at })),
      invites: invites.filter(r=>!blocked(this.deps,r.sender_id,r.recipient_id)).map(r => { const room = this.deps.sessionRepo.findById(r.session_id)!;
        const valid = this.friendship(r.sender_id, r.recipient_id)?.status === 'accepted';
        const expired = !valid || room.status === 'cancelled' || r.status === 'pending' && (r.expires_at <= this.now || room.status !== 'waiting');
        return { id: r.id, direction: r.sender_id === id ? 'outgoing' : 'incoming', person: this.person(r.sender_id === id ? r.recipient_id : r.sender_id), status: expired ? 'expired' : r.status, roomCode: room.room_code, kind: room.scenario_id as 'texas-holdem' | 'werewolf', expiresAt: r.expires_at };
      }),
    };
  }
  dismiss(owner: string, id: string) {
    if (!this.db.prepare('UPDATE social_recommendations SET dismissed=1 WHERE id=? AND profile_id=?').run(id, owner).changes) fail('没有这条推荐。', 403);
    return { ok: true };
  }
  request(owner: string, target: string) {
    return this.deps.sessionRepo.transaction(() => {
      this.requireAccount(owner); this.requireAccount(target);
      if (owner === target) fail('不能添加自己。');
      if (blocked(this.deps,owner,target)) fail('当前不能发送好友申请。',403);
      const old = this.friendship(owner, target);
      if (old?.status === 'accepted' || old?.status === 'pending') return { id: old.id, status: old.status };
      if (old && Date.parse(this.now) - Date.parse(old.updated_at) < 86_400_000) fail('对方已拒绝或关系已解除，请一天后再发申请。');
      for (const id of [owner, target]) {
        const count = this.db.prepare("SELECT COUNT(*) AS n FROM friendships WHERE (low_id=? OR high_id=?) AND status IN ('accepted','pending')").get(id, id) as { n: number };
        if (count.n >= 250) fail('好友和待处理申请数量已达上限，请先处理已有申请。');
      }
      const id = old?.id ?? 'friend_' + randomUUID();
      if (old) this.db.prepare("UPDATE friendships SET status='pending', requested_by=?,created_at=?,updated_at=? WHERE id=?").run(owner, this.now, this.now, id);
      else this.db.prepare("INSERT INTO friendships VALUES (?,?,?,?,'pending',?,?)").run(id, ...this.pair(owner, target), owner, this.now, this.now);
      return { id, status: 'pending' };
    });
  }
  decide(owner: string, id: string, accept: boolean) {
    return this.deps.sessionRepo.transaction(() => {
      const row = this.db.prepare('SELECT * FROM friendships WHERE id=?').get(id) as Friendship | undefined;
      if (!row || ![row.low_id, row.high_id].includes(owner) || row.requested_by === owner) fail('只有收到申请的人可以决定。', 403);
      if (blocked(this.deps,row.low_id,row.high_id)) fail('好友申请已失效。',403);
      const status = accept ? 'accepted' : 'declined';
      if (row.status === status) return { ok: true };
      if (row.status !== 'pending') fail('申请已经处理。');
      this.db.prepare('UPDATE friendships SET status=?,updated_at=? WHERE id=?').run(status, this.now, id);
      return { ok: true };
    });
  }
  remove(owner: string, id: string) {
    const result = this.db.prepare("UPDATE friendships SET status='removed',updated_at=? WHERE id=? AND (low_id=? OR high_id=?)").run(this.now, id, owner, owner);
    if (!result.changes) fail('没有这段好友关系。', 403);
    const row=this.db.prepare('SELECT low_id,high_id FROM friendships WHERE id=?').get(id) as {low_id:string;high_id:string};
    this.db.prepare("UPDATE social_agent_requests SET status='cancelled',updated_at=?,error='好友关系已解除，许可已取消。' WHERE status IN ('pending','approved') AND ((owner_id=? AND target_id=?) OR (owner_id=? AND target_id=?))").run(this.now,row.low_id,row.high_id,row.high_id,row.low_id);
    return { ok: true };
  }
  invite(owner: string, target: string, code: string) {
    return this.deps.sessionRepo.transaction(() => {
      requireContact(this.deps,owner,target,'invite');
      const room = playerRoom(this.deps, this.deps.playerRepo.byId(owner)!, code); requireRoomHost(room);
      if (!room.seats.some(s => s.state === 'open')) fail('房间已满。');
      const old = this.db.prepare('SELECT * FROM friend_game_invites WHERE sender_id=? AND recipient_id=? AND session_id=?').get(owner, target, room.sessionId) as Invite | undefined;
      if (old) return { id: old.id, status: old.expires_at <= this.now ? 'expired' : old.status };
      const id = 'invite_' + randomUUID(), expires = new Date(this.deps.clock.epochMs() + 900_000).toISOString();
      this.db.prepare("INSERT INTO friend_game_invites VALUES (?,?,?,?,'pending',?,?)").run(id, owner, target, room.sessionId, this.now, expires);
      return { id, status: 'pending' };
    });
  }
  decideInvite(owner: string, id: string, accept: boolean) {
    return this.deps.sessionRepo.transaction(() => {
      const row = this.db.prepare('SELECT * FROM friend_game_invites WHERE id=?').get(id) as Invite | undefined;
      if (!row || row.recipient_id !== owner) fail('只有受邀者可以处理邀请。', 403);
      if (this.friendship(owner, row.sender_id)?.status !== 'accepted') fail('好友关系已解除，邀请已失效。');
      requireContact(this.deps,row.sender_id,owner,'invite');
      const room = this.deps.sessionRepo.findById(row.session_id)!;
      if (row.status === 'accepted' && accept) return playerRoom(this.deps, this.deps.playerRepo.byId(owner)!, room.room_code);
      if (row.status !== 'pending' || row.expires_at <= this.now || room.status !== 'waiting') fail('这次邀请已经处理或失效。');
      // Failure to join (full/busy/disconnected) leaves the invitation pending.
      const joined = accept ? joinPlayerRoom(this.deps, this.deps.playerRepo.byId(owner)!, room.room_code) : null;
      this.db.prepare('UPDATE friend_game_invites SET status=? WHERE id=?').run(accept ? 'accepted' : 'declined', id);
      return joined ?? { ok: true };
    });
  }
}
