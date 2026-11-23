import type Database from "better-sqlite3";
import type { ReactionTask, TableMessage } from "@fieldtrip/protocol";

export class CommunicationRepo {
  public constructor(private readonly db: Database.Database) {}

  public transaction<T>(work: () => T): T { return this.db.transaction(work)(); }

  public message(id: string) {
    return this.db.prepare("SELECT * FROM table_messages WHERE id = ?").get(id) as TableMessage | undefined;
  }
  public byKey(sessionId: string, agentId: string, key: string) {
    return this.db.prepare("SELECT * FROM table_messages WHERE session_id = ? AND agent_id = ? AND idempotency_key = ?")
      .get(sessionId, agentId, key) as TableMessage | undefined;
  }
  public hasShouted(sessionId: string, agentId: string, stage: string) {
    return !!this.db.prepare("SELECT 1 FROM table_messages WHERE session_id = ? AND agent_id = ? AND stage = ? AND kind = 'shout'")
      .get(sessionId, agentId, stage);
  }
  public insertMessage(message: TableMessage): void {
    this.db.prepare("INSERT INTO table_messages (id, session_id, agent_id, kind, parent_id, stage, text, idempotency_key, created_at) VALUES (@id, @session_id, @agent_id, @kind, @parent_id, @stage, @text, @idempotency_key, @created_at)")
      .run(message);
  }
  public insertTask(task: ReactionTask): void {
    this.db.prepare("INSERT INTO reaction_tasks (id, session_id, message_id, agent_id, status, deadline, created_at, updated_at, result_json) VALUES (@id, @session_id, @message_id, @agent_id, @status, @deadline, @created_at, @updated_at, @result_json)")
      .run(task);
  }
  public task(id: string) {
    return this.db.prepare("SELECT * FROM reaction_tasks WHERE id = ?").get(id) as ReactionTask | undefined;
  }
  public pending(agentId?: string): ReactionTask[] {
    return this.db.prepare(`SELECT * FROM reaction_tasks WHERE status IN ('queued', 'running') ${agentId ? "AND agent_id = ?" : ""} ORDER BY created_at, rowid LIMIT 100`)
      .all(...(agentId ? [agentId] : [])) as ReactionTask[];
  }
  public expiryCandidates(): ReactionTask[] {
    // Expiry must inspect every pending task, including those beyond a delivery batch.
    return this.db.prepare("SELECT * FROM reaction_tasks WHERE status IN ('queued', 'running') ORDER BY created_at, rowid")
      .all() as ReactionTask[];
  }
  public updateTask(id: string, status: ReactionTask["status"], now: string, result: unknown = null, deadline?: string): void {
    this.db.prepare("UPDATE reaction_tasks SET status = ?, updated_at = ?, result_json = ?, deadline = COALESCE(?, deadline) WHERE id = ?")
      .run(status, now, result === null ? null : JSON.stringify(result), deadline ?? null, id);
  }
  public tasksForSession(sessionId: string): ReactionTask[] {
    return this.db.prepare("SELECT * FROM reaction_tasks WHERE session_id = ? ORDER BY created_at, rowid")
      .all(sessionId) as ReactionTask[];
  }
}
