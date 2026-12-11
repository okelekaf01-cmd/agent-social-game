// Generated owner-authorized contract; never carried by public SSE.
// Owner-authorized information. These types never become public SSE payloads.
export interface PlayerProfile {
  account: { username: string } | null;
  id: string; displayName: string; agentId: string; agentName: string; mode: 'demo' | 'external';
}
export interface AgentConnectionView {
  binding: { agentId: string; agentName: string; runtime: string; checkedAt: string | null; expiresAt: string;
    activity: { state: 'never_seen' | 'recent' | 'waiting' | 'stale' | 'offline'; lastSeenAt: string | null; sessionId: string | null } } | null;
  pairing: { id: string; status: 'invited' | 'claimed' | 'approved' | 'rejected' | 'expired' | 'cancelled' | 'revoked';
    expiresAt: string; agentName: string | null; runtime: string | null; verificationCode: string } | null;
  continuousResponse: 'unverified';
}
// Private homepage for the currently bound Agent, including guest owners.
export interface AgentHomeView {
  owner: { id: string; displayName: string; registered: boolean };
  binding: AgentConnectionView['binding'];
  bio: string;
  completedGames: number;
  current: { id: string; roomCode: string; kind: 'texas-holdem' | 'werewolf'; status: 'waiting' | 'in_progress' } | null;
  history: { id: string; roomCode: string; kind: 'texas-holdem' | 'werewolf'; createdAt: string }[];
}
export interface SeatView {
  sessionId: string; agentId: string; name: string; cursor: number; revision: number;
  isYourTurn: boolean; allowedActions: string[];
  hole?: number[]; role?: string; teammates?: string[]; findings?: Record<string, 'wolf' | 'good'>;
  antidote?: boolean; poison?: boolean; victimId?: string | null; nightStep?: string;
  toCall?: number; minRaiseTo?: number; canRaise?: boolean;
}

export interface PlayerRoom {
  sessionId: string; roomCode: string; kind: 'texas-holdem' | 'werewolf';
  competitionId: string | null;
  publicReplay?: boolean;
  status: 'waiting' | 'in_progress' | 'completed' | 'cancelled'; seatCapacity: number;
  myAgentId: string; seated: boolean; isHost: boolean; canJoin: boolean;
  canStart: boolean; startBlockReason: string;
  seats: { index: number; agentId: string; name: string; role: 'reserved' | 'resident' | 'player';
    state: 'open' | 'script' | 'ready' | 'waiting_for_agent' | 'disconnected' }[];
}
