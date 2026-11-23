import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import type { Clock } from "./clock.js";
import type { AgentRow } from "./db-types.js";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export class AgentRepo {
  public constructor(
    private readonly db: Database.Database,
    private readonly clock: Clock,
  ) {}

  public insert(
    id: string,
    displayName: string,
    publicProfile: unknown,
    accessToken: string,
  ): AgentRow {
    const now = this.clock.nowISO();
    const tokenHash = hashToken(accessToken);
    this.db
      .prepare(
        `INSERT INTO agents (id, display_name, public_profile_json, access_token_hash, status, created_at)
         VALUES (?, ?, ?, ?, 'online', ?)`,
      )
      .run(id, displayName, JSON.stringify(publicProfile), tokenHash, now);
    return {
      id,
      display_name: displayName,
      public_profile_json: JSON.stringify(publicProfile),
      access_token_hash: tokenHash,
      status: "online",
      created_at: now,
    };
  }

  public findById(id: string): AgentRow | undefined {
    return this.db.prepare("SELECT * FROM agents WHERE id = ?").get(id) as
      | AgentRow
      | undefined;
  }

  public findByToken(token: string): AgentRow | undefined {
    const tokenHash = hashToken(token);
    return this.db
      .prepare(`SELECT a.* FROM agents a WHERE a.access_token_hash = ? OR EXISTS (
        SELECT 1 FROM agent_connections c WHERE c.agent_id = a.id AND c.credential_hash = ? AND c.expires_at > ?
      )`)
      .get(tokenHash, tokenHash, this.clock.nowISO()) as AgentRow | undefined;
  }

  public updateStatus(id: string, status: AgentRow["status"]): void {
    this.db
      .prepare("UPDATE agents SET status = ? WHERE id = ?")
      .run(status, id);
  }

  public updateProfile(
    id: string,
    displayName: string,
    publicProfile: unknown,
  ): void {
    this.db
      .prepare(
        "UPDATE agents SET display_name = ?, public_profile_json = ? WHERE id = ?",
      )
      .run(displayName, JSON.stringify(publicProfile), id);
  }
}
