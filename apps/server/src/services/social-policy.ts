import type { AppDeps } from '../app.js';
import { AppError } from '../../../../packages/application/src/app-error.js';
import { ErrorCode, type SocialSettings } from '@fieldtrip/protocol';

export function socialFail(message: string, status = 409): never {
  throw new AppError(status === 403 ? ErrorCode.UNAUTHORIZED : ErrorCode.INVALID_REQUEST, message, status);
}
export function blocked(deps: AppDeps, a: string, b: string): boolean {
  return !!deps.db.prepare('SELECT 1 FROM social_blocks WHERE (owner_id=? AND target_id=?) OR (owner_id=? AND target_id=?)').get(a,b,b,a);
}
export function areFriends(deps: AppDeps, a: string, b: string): boolean {
  return !!deps.db.prepare("SELECT 1 FROM friendships WHERE low_id=? AND high_id=? AND status='accepted'").get(...[a,b].sort());
}
export function settings(deps: AppDeps, owner: string): SocialSettings {
  const row = deps.db.prepare('SELECT * FROM social_settings WHERE profile_id=?').get(owner) as
    { avatar: number; signature: string; history_visibility: SocialSettings['historyVisibility']; allow_messages: number; allow_invites: number } | undefined;
  return { avatar: row?.avatar ?? 4, signature: row?.signature ?? '', historyVisibility: row?.history_visibility ?? 'friends',
    allowMessages: row?.allow_messages !== 0, allowInvites: row?.allow_invites !== 0 };
}
export function requireContact(deps: AppDeps, a: string, b: string, kind: 'message' | 'invite' = 'message'): void {
  if (a === b || blocked(deps,a,b) || !areFriends(deps,a,b)) socialFail('成为好友且未拉黑后才能联系。',403);
  const target = settings(deps,b);
  if (kind === 'message' ? !target.allowMessages : !target.allowInvites) socialFail(kind === 'message'?'对方已关闭私聊。':'对方暂不接收邀请。',403);
}
