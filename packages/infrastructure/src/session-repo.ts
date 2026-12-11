import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import type { AgentId } from "@fieldtrip/game-kernel";
import type { Clock } from "./clock.js";
import type { SessionRow, ParticipantRow } from "./db-types.js";
import { CompetitionRepo, OPEN_HOLDEM_COMPETITION } from "./competition-repo.js";

export const DEFAULT_ROUND_MS = 60_000; // 60s per round timeout
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export class SessionRepo {
  readonly competitions: CompetitionRepo;

  public constructor(
    private readonly db: Database.Database,
    private readonly clock: Clock,
    enableInternalCompetition = false,
    enableOpenCompetition = false,
  ) {
    this.competitions = new CompetitionRepo(db, clock, enableInternalCompetition, enableOpenCompetition);
  }

  public transaction<T>(work: () => T): T {
    return this.db.transaction(work).immediate();
  }
  public savePrivateFrame(sessionId: string, revision: number, state: unknown): void {
    this.db.prepare('INSERT INTO table_private_frames VALUES (?, ?, ?) ON CONFLICT(session_id, revision) DO UPDATE SET state_json = excluded.state_json').run(sessionId, revision, JSON.stringify(state));
  }
  public privateFrame(sessionId: string, revision: number): unknown | null {
    const row = this.db.prepare('SELECT state_json FROM table_private_frames WHERE session_id = ? AND revision = ?').get(sessionId, revision) as { state_json: string } | undefined;
    return row ? JSON.parse(row.state_json) : null;
  }

  public findAcceptedRequest(sessionId: string, key: string) {
    return this.db.prepare(
      "SELECT agent_id, intent_json FROM action_requests WHERE session_id = ? AND idempotency_key = ? AND accepted = 1 LIMIT 1",
    ).get(sessionId, key) as { agent_id: string; intent_json: string } | undefined;
  }

  public create(
    id: string,
    roomCode: string,
    scenarioId: string,
    visibility: "private" | "link" | "public",
    seatCapacity: number,
    hostAgentId: AgentId | null,
    hostToken: string,
    initialState: unknown,
    deadlineISO: string,
    competitionId: string | null = null,
  ): SessionRow {
    const now = this.clock.nowISO();
    this.db
      .prepare(
        `INSERT INTO sessions (id, room_code, scenario_id, scenario_version, visibility, state_json, revision, status, seat_capacity, host_agent_id, host_token_hash, deadline, created_at, competition_id)
         VALUES (?, ?, ?, 1, ?, ?, 0, 'waiting', ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        roomCode,
        scenarioId,
        visibility,
        JSON.stringify(initialState),
        seatCapacity,
        hostAgentId,
        hashToken(hostToken),
        deadlineISO,
        now,
        competitionId,
      );
    return {
      id,
      room_code: roomCode,
      scenario_id: scenarioId,
      scenario_version: 1,
      visibility,
      state_json: JSON.stringify(initialState),
      revision: 0,
      status: "waiting",
      seat_capacity: seatCapacity,
      host_agent_id: hostAgentId,
      host_token_hash: hashToken(hostToken),
      deadline: deadlineISO,
      created_at: now,
      completed_at: null,
      competition_id: competitionId,
    };
  }

  public findById(id: string): SessionRow | undefined {
    return this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as
      | SessionRow
      | undefined;
  }

  public findByRoomCode(roomCode: string): SessionRow | undefined {
    return this.db.prepare("SELECT * FROM sessions WHERE room_code = ?").get(roomCode) as
      | SessionRow
      | undefined;
  }

  public roomCodeExists(roomCode: string): boolean {
    const row = this.db
      .prepare("SELECT 1 FROM sessions WHERE room_code = ?")
      .get(roomCode);
    return row !== undefined;
  }

  public assertHostToken(sessionId: string, hostToken: string): boolean {
    const row = this.db
      .prepare("SELECT 1 FROM sessions WHERE id = ? AND host_token_hash = ?")
      .get(sessionId, hashToken(hostToken));
    return row !== undefined;
  }

  public canStartWithoutHostToken(sessionId: string): boolean {
    const row = this.db
      .prepare("SELECT 1 FROM sessions WHERE id = ? AND host_token_hash = 'legacy_session'")
      .get(sessionId);
    return row !== undefined;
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
         SET state_json = ?, revision = revision + 1, status = ?,
             completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END
         WHERE id = ? AND revision = ?`,
      )
      .run(JSON.stringify(newState), status, status, this.clock.nowISO(), id, expectedRevision);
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
         WHERE status = 'in_progress' AND deadline < ? AND (competition_id IS NULL OR competition_id = ? OR ? = 1)`,
      )
      .all(nowISO, OPEN_HOLDEM_COMPETITION, this.competitions.internalEnabled ? 1 : 0) as SessionRow[];
  }

  public listPublic(limit: number): SessionRow[] {
    return this.db
      .prepare(
        `SELECT * FROM sessions
         WHERE visibility = 'public' AND competition_id IS NULL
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
    role: ParticipantRow["role"],
  ): void {
    this.db
      .prepare(
        `INSERT INTO session_participants (session_id, agent_id, seat_index, delivery_mode, role)
         VALUES (?, ?, ?, 'poll', ?)`,
      )
      .run(sessionId, agentId, seatIndex, role);
  }

  public resetTurnDeadline(id: string): void {
    this.updateDeadline(id, new Date(this.clock.epochMs() + DEFAULT_ROUND_MS).toISOString());
  }

  public replaceWaitingParticipantAndState(
    sessionId: string,
    previousAgentId: AgentId,
    nextAgentId: AgentId,
    role: ParticipantRow["role"],
    expectedRevision: number,
    newState: unknown,
    claimHost = false,
  ): boolean {
    const replace = this.db.transaction(() => {
      const sessionResult = this.db
        .prepare(
          `UPDATE sessions
           SET state_json = ?,
               host_agent_id = CASE
                 WHEN ? = 1 AND host_agent_id IS NULL THEN ?
                 ELSE host_agent_id
               END
           WHERE id = ? AND revision = ? AND status = 'waiting'`,
        )
        .run(
          JSON.stringify(newState),
          claimHost ? 1 : 0,
          nextAgentId,
          sessionId,
          expectedRevision,
        );
      if (sessionResult.changes === 0) {
        return false;
      }

      const participantResult = this.db
        .prepare(
          `UPDATE session_participants
           SET agent_id = ?, role = ?
           WHERE session_id = ? AND agent_id = ? AND role = 'reserved'`,
        )
        .run(nextAgentId, role, sessionId, previousAgentId);
      if (participantResult.changes !== 1) {
        throw new Error("Reserved seat changed while it was being claimed.");
      }
      return true;
    });

    try {
      return replace();
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "Reserved seat changed while it was being claimed."
      ) {
        return false;
      }
      throw error;
    }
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
