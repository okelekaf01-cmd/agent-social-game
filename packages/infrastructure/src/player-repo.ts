import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { systemClock, type Clock } from './clock.js';
export interface PlayerRow { id: string; display_name: string; agent_id: string; token_hash: string; created_at: string }
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
export class PlayerRepo {
  public constructor(private readonly db: Database.Database, private readonly clock: Clock = systemClock) {}
  public insert(id: string, name: string, agentId: string, token: string, at: string): void {
    this.db.prepare('INSERT INTO player_profiles VALUES (?, ?, ?, ?, ?)').run(id, name, agentId, hash(token), at);
  }
  public findByToken(token: string): PlayerRow | undefined {
    if (!token) return undefined;
    // Registering upgrades the existing profile, but permanently retires its old guest cookie.
    return this.db.prepare(`SELECT p.* FROM player_profiles p WHERE
      (p.token_hash = ? AND NOT EXISTS (SELECT 1 FROM player_accounts a WHERE a.profile_id=p.id)) OR
      EXISTS (SELECT 1 FROM player_logins l WHERE l.profile_id=p.id AND l.token_hash=? AND l.expires_at>?)`)
      .get(hash(token), hash(token), this.clock.nowISO()) as PlayerRow | undefined;
  }
  public account(profileId: string): { username: string; password_hash: string; profile_id: string } | undefined {
    return this.db.prepare('SELECT * FROM player_accounts WHERE profile_id=?').get(profileId) as ReturnType<PlayerRepo['account']>;
  }
  public accountByName(username: string): ReturnType<PlayerRepo['account']> {
    return this.db.prepare('SELECT * FROM player_accounts WHERE username=?').get(username) as ReturnType<PlayerRepo['account']>;
  }
  public byId(id: string): PlayerRow | undefined { return this.db.prepare('SELECT * FROM player_profiles WHERE id=?').get(id) as PlayerRow | undefined; }
  public register(profileId: string, username: string, passwordHash: string, name: string): void {
    this.db.prepare('INSERT INTO player_accounts VALUES (?,?,?,?)').run(profileId, username, passwordHash, this.clock.nowISO());
    this.db.prepare('UPDATE player_profiles SET display_name=? WHERE id=?').run(name, profileId);
  }
  public createLogin(profileId: string, token: string, expiresAt: string): void {
    this.db.prepare('DELETE FROM player_logins WHERE expires_at<=?').run(this.clock.nowISO());
    this.db.prepare('INSERT INTO player_logins VALUES (?,?,?,?)').run(hash(token), profileId, expiresAt, this.clock.nowISO());
  }
  public logout(token: string): void { this.db.prepare('DELETE FROM player_logins WHERE token_hash=?').run(hash(token)); }
  public changePassword(profileId: string, passwordHash: string): void {
    this.db.prepare('UPDATE player_accounts SET password_hash=? WHERE profile_id=?').run(passwordHash, profileId);
    this.db.prepare('DELETE FROM player_logins WHERE profile_id=?').run(profileId);
  }
  public ownTable(sessionId: string, profileId: string, agentId: string): void { this.db.prepare('INSERT INTO player_tables VALUES (?, ?, ?)').run(sessionId, profileId, agentId); }
  public ownsTable(sessionId: string, profileId: string, agentId: string): boolean { return !!this.db.prepare('SELECT 1 FROM player_tables WHERE session_id = ? AND profile_id = ? AND agent_id = ?').get(sessionId, profileId, agentId); }
  public isDemoAgent(agentId: string): boolean { return !!this.db.prepare('SELECT 1 FROM player_profiles WHERE agent_id = ?').get(agentId); }
}
