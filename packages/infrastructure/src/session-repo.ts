import type Database from "better-sqlite3";
import type { AgentId } from "@fieldtrip/game-kernel";
import type { Clock } from "./clock.js";
import type { SessionRow, ParticipantRow } from "./db-types.js";

const DEFAULT_ROUND_MS = 60_000; // 60s per round timeout

export class SessionRepo {
  public constructor(
    private readonly db: Database.Database,
    private readonly clock: Clock,
  ) {}

  public create(
    id: string,
    scenarioId: string,
    visibility: "private" | "link" | "public",
    initialState: unknown,
    deadlineISO: string,
  ): SessionRow {
    const now = this.clock.nowISO();
    this.db
      .prepare(
        `INSERT INTO sessions (id, scenario_id, scenario_version, visibility, state_json, revision, status, deadline, created_at)
         VALUES (?, ?, 1, ?, ?, 0, 'waiting', ?, ?)`,
      )
      .run(id, scenarioId, visibility, JSON.stringify(initialState), deadlineISO, now);
    return {
      id,
      scenario_id: scenarioId,
      scenario_version: 1,
      visibility,
      state_json: JSON.stringify(initialState),
      revision: 0,
      status: "waiting",
      deadline: deadlineISO,
      created_at: now,
      completed_at: null,
    };
  }

  public findById(id: string): SessionRow | undefined {
    return this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as
      | SessionRow
      | undefined;
  }

  /** Optimistic update: returns true if the revision matched and update succeeded. */
  public updateState(
    id: string,
    expectedRevision: number,
    newState: unknown,
    status: SessionRow["status"],
  ): boolean {
    const result = this.db
      .prepare(
        `UPDATE sessions
         SET state_json = ?, revision = revision + 1, status = ?
         WHERE id = ? AND revision = ?`,
      )
      .run(JSON.stringify(newState), status, id, expectedRevision);
    return result.changes > 0;
  }

  public updateStatus(id: string, status: SessionRow["status"]): void {
    const now = this.clock.nowISO();
    if (status === "completed") {
      this.db
        .prepare("UPDATE sessions SET status = ?, completed_at = ? WHERE id = ?")
        .run(status, now, id);
    } else {
      this.db
        .prepare("UPDATE sessions SET status = ? WHERE id = ?")
        .run(status, id);
    }
  }

  public updateDeadline(id: string, deadlineISO: string): void {
    this.db
      .prepare("UPDATE sessions SET deadline = ? WHERE id = ?")
      .run(deadlineISO, id);
  }

  public findTimedOut(nowISO: string): SessionRow[] {
    return this.db
      .prepare(
        `SELECT * FROM sessions
         WHERE status = 'in_progress' AND deadline < ?`,
      )
      .all(nowISO) as SessionRow[];
  }

  public listPublic(limit: number): SessionRow[] {
    return this.db
      .prepare(
        `SELECT * FROM sessions
         WHERE visibility = 'public'
         ORDER BY created_at DESC
         LIMIT ?`,
      )
      .all(limit) as SessionRow[];
  }

  // ── Participants ──────────────────────────────────────────

  public addParticipant(
    sessionId: string,
    agentId: AgentId,
    seatIndex: number,
  ): void {
    this.db
      .prepare(
        `INSERT INTO session_participants (session_id, agent_id, seat_index, delivery_mode)
         VALUES (?, ?, ?, 'poll')`,
      )
      .run(sessionId, agentId, seatIndex);
  }

  public getParticipants(sessionId: string): ParticipantRow[] {
    return this.db
      .prepare("SELECT * FROM session_participants WHERE session_id = ?")
      .all(sessionId) as ParticipantRow[];
  }

  public isParticipant(sessionId: string, agentId: AgentId): boolean {
    const row = this.db
      .prepare(
        "SELECT 1 FROM session_participants WHERE session_id = ? AND agent_id = ?",
      )
      .get(sessionId, agentId);
    return row !== undefined;
  }

  // ── Action Requests ───────────────────────────────────────

  public recordActionRequest(
    id: string,
    sessionId: string,
    agentId: AgentId,
    idempotencyKey: string,
    intent: unknown,
    accepted: boolean,
    errorCode: string | null,
  ): void {
    const now = this.clock.nowISO();
    this.db
      .prepare(
        `INSERT INTO action_requests (id, session_id, agent_id, idempotency_key, intent_json, accepted, error_code, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, sessionId, agentId, idempotencyKey, JSON.stringify(intent), accepted ? 1 : 0, errorCode, now);
  }
}

export function computeDeadlineISO(clock: Clock, roundCount: number): string {
  const ms = clock.epochMs() + roundCount * DEFAULT_ROUND_MS;
  return new Date(ms).toISOString();
}
