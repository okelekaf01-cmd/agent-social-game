import type Database from 'better-sqlite3';
import type { Clock } from './clock.js';

export const RESPONSE_WINDOW_MS = 90_000;
export type ActivityState = 'recent' | 'waiting' | 'offline';
export interface AgentActivity {
  state: ActivityState | 'never_seen' | 'stale';
  lastSeenAt: string | null;
  sessionId: string | null;
}
export class PresenceRepo {
  constructor(private readonly db: Database.Database, private readonly clock: Clock) {}
  mark(agentId: string, state: ActivityState, sessionId: string | null = null) {
    this.db.prepare(`INSERT INTO agent_presence (agent_id, state, last_seen_at, session_id) VALUES (?, ?, ?, ?)
      ON CONFLICT(agent_id) DO UPDATE SET state = excluded.state, last_seen_at = excluded.last_seen_at, session_id = excluded.session_id`)
      .run(agentId, state, this.clock.nowISO(), sessionId);
  }
  noteActivity(agentId: string, sessionId?: string) {
    const row = this.db.prepare('SELECT state, session_id FROM agent_presence WHERE agent_id = ?').get(agentId) as { state: ActivityState; session_id: string | null } | undefined;
    this.mark(agentId, row?.state === 'waiting' && (!sessionId || row.session_id === sessionId) ? 'waiting' : 'recent', sessionId ?? row?.session_id ?? null);
  }
  read(agentId: string): AgentActivity {
    const row = this.db.prepare('SELECT state, last_seen_at, session_id FROM agent_presence WHERE agent_id = ?').get(agentId) as
      { state: ActivityState; last_seen_at: string; session_id: string | null } | undefined;
    if (!row) return { state: 'never_seen', lastSeenAt: null, sessionId: null };
    return { state: row.state === 'offline' ? 'offline' : this.clock.epochMs() - Date.parse(row.last_seen_at) >= RESPONSE_WINDOW_MS ? 'stale' : row.state,
      lastSeenAt: row.last_seen_at, sessionId: row.session_id };
  }
}
