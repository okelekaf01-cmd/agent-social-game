import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { Clock } from './clock.js';

export type PairingStatus = 'invited' | 'claimed' | 'approved' | 'rejected' | 'expired' | 'cancelled' | 'revoked';
export interface PairingRow {
  id: string; profile_id: string; invite_hash: string; claim_hash: string | null;
  agent_id: string | null; runtime: string | null; verification_code: string;
  credential_hash: string | null; expires_at: string; status: PairingStatus; created_at: string;
}
export interface ConnectionRow {
  profile_id: string; agent_id: string; runtime: string; credential_hash: string;
  created_at: string; expires_at: string; checked_at: string | null;
  challenge_hash: string | null; challenge_deadline: string | null;
}
export const pairingHash = (value: string) => createHash('sha256').update(value).digest('hex');
export const pairingCredential = (id: string, claimKey: string) => 'pagt_' + pairingHash('tavern-game-credential-v1:' + id + ':' + claimKey);

export class PairingRepo {
  constructor(private readonly db: Database.Database, private readonly clock: Clock) {}
  create(profileId: string) {
    const inviteCode = randomBytes(16).toString('hex'), id = 'pair_' + randomUUID();
    const now = this.clock.nowISO(), expiresAt = new Date(this.clock.epochMs() + 5 * 60_000).toISOString();
    this.db.transaction(() => {
      this.db.prepare("UPDATE agent_pairings SET status = 'cancelled' WHERE profile_id = ? AND status IN ('invited', 'claimed')").run(profileId);
      this.db.prepare(`INSERT INTO agent_pairings (id, profile_id, invite_hash, verification_code, expires_at, status, created_at)
        VALUES (?, ?, ?, ?, ?, 'invited', ?)`).run(id, profileId, pairingHash(inviteCode), randomBytes(3).toString('hex').toUpperCase(), expiresAt, now);
    })();
    return { id, inviteCode, expiresAt };
  }
  byId(id: string): PairingRow | undefined { return this.expire(this.db.prepare('SELECT * FROM agent_pairings WHERE id = ?').get(id) as PairingRow | undefined); }
  byInvite(code: string): PairingRow | undefined { return this.expire(this.db.prepare('SELECT * FROM agent_pairings WHERE invite_hash = ?').get(pairingHash(code)) as PairingRow | undefined); }
  latest(profileId: string): PairingRow | undefined { return this.expire(this.db.prepare('SELECT * FROM agent_pairings WHERE profile_id = ? ORDER BY rowid DESC LIMIT 1').get(profileId) as PairingRow | undefined); }
  private expire(row: PairingRow | undefined) {
    if (row && ['invited', 'claimed'].includes(row.status) && row.expires_at <= this.clock.nowISO()) {
      this.db.prepare("UPDATE agent_pairings SET status = 'expired' WHERE id = ?").run(row.id); row.status = 'expired';
    }
    return row;
  }
  claim(id: string, agentId: string, runtime: string, claimKey: string) {
    this.db.prepare("UPDATE agent_pairings SET agent_id = ?, runtime = ?, claim_hash = ?, credential_hash = ?, status = 'claimed' WHERE id = ? AND status = 'invited'")
      .run(agentId, runtime, pairingHash(claimKey), pairingHash(pairingCredential(id, claimKey)), id);
  }
  connection(profileId: string): ConnectionRow | undefined {
    return this.db.prepare('SELECT * FROM agent_connections WHERE profile_id = ? AND expires_at > ?').get(profileId, this.clock.nowISO()) as ConnectionRow | undefined;
  }
  forAgent(agentId: string): ConnectionRow | undefined {
    return this.db.prepare('SELECT * FROM agent_connections WHERE agent_id = ? AND expires_at > ?').get(agentId, this.clock.nowISO()) as ConnectionRow | undefined;
  }
  approve(row: PairingRow) {
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM agent_connections WHERE profile_id = ? AND expires_at <= ?').run(row.profile_id, this.clock.nowISO());
      this.db.prepare(`INSERT INTO agent_connections (profile_id, agent_id, runtime, credential_hash, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?)`).run(row.profile_id, row.agent_id, row.runtime, row.credential_hash, this.clock.nowISO(), new Date(this.clock.epochMs() + 30 * 24 * 60 * 60_000).toISOString());
      this.db.prepare("UPDATE agent_pairings SET status = 'approved' WHERE id = ?").run(row.id);
    })();
  }
  reject(id: string) { this.db.prepare("UPDATE agent_pairings SET status = 'rejected' WHERE id = ?").run(id); }
  revoke(profileId: string) {
    this.db.transaction(() => {
      this.db.prepare("UPDATE agent_pairings SET status = 'revoked' WHERE profile_id = ? AND status = 'approved'").run(profileId);
      this.db.prepare("UPDATE agent_pairings SET status = 'cancelled' WHERE profile_id = ? AND status IN ('invited', 'claimed')").run(profileId);
      this.db.prepare('DELETE FROM agent_connections WHERE profile_id = ?').run(profileId);
    })();
  }
  challenge(agentId: string) {
    const nonce = randomBytes(24).toString('hex'), expiresAt = new Date(this.clock.epochMs() + 60_000).toISOString();
    this.db.prepare('UPDATE agent_connections SET challenge_hash = ?, challenge_deadline = ?, checked_at = NULL WHERE agent_id = ?').run(pairingHash(nonce), expiresAt, agentId);
    return { nonce, expiresAt, protocol: 'tavern-http-v1' as const };
  }
  check(agentId: string, nonce: string): boolean {
    const row = this.forAgent(agentId);
    if (!row || row.challenge_hash !== pairingHash(nonce)) return false;
    if (row.checked_at) return true;
    if (!row.challenge_deadline || row.challenge_deadline <= this.clock.nowISO()) return false;
    this.db.prepare('UPDATE agent_connections SET checked_at = ? WHERE agent_id = ?').run(this.clock.nowISO(), agentId); return true;
  }
}
