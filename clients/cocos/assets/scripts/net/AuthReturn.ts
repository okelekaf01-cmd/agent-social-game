export type SocialPage = 'profile' | 'requests' | 'friends' | 'privacy' | 'agent' | 'letters';
export type AuthDestination = { kind: 'agent' } | { kind: 'social'; page: SocialPage; sessionId?: string };

// A fixed in-app destination, never an arbitrary return URL or a different owner's ID.
export function parseAuthDestination(value: unknown): AuthDestination | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (v.kind === 'agent') return { kind: 'agent' };
  if (v.kind !== 'social' || !['profile','requests','friends','privacy','agent','letters'].includes(String(v.page))) return null;
  if (v.sessionId !== undefined && (typeof v.sessionId !== 'string' || !/^ses_[a-zA-Z0-9-]{1,100}$/.test(v.sessionId))) return null;
  return { kind: 'social', page: v.page as SocialPage, ...(v.sessionId ? { sessionId: v.sessionId as string } : {}) };
}
