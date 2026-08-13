import type Database from "better-sqlite3";
import type { Clock } from "./clock.js";
import type { EventRow } from "./db-types.js";

export class EventLog {
  public constructor(
    private readonly db: Database.Database,
    private readonly clock: Clock,
  ) {}

  public append(
    sessionId: string,
    type: string,
    event: unknown,
  ): EventRow {
    const now = this.clock.nowISO();
    const result = this.db
      .prepare(
        `INSERT INTO session_events (session_id, type, event_json, cursor, created_at)
         VALUES (?, ?, ?, (SELECT COALESCE(MAX(cursor), -1) + 1 FROM session_events WHERE session_id = ?), ?)`,
      )
      .run(sessionId, type, JSON.stringify(event), sessionId, now);
    return {
      id: result.lastInsertRowid as number,
      session_id: sessionId,
      type,
      event_json: JSON.stringify(event),
      cursor: result.lastInsertRowid as number,
      created_at: now,
    };
  }

  public appendBatch(
    sessionId: string,
    events: readonly { type: string; event: unknown }[],
  ): EventRow[] {
    const now = this.clock.nowISO();
    const rows: EventRow[] = [];
    const insert = this.db.prepare(
      `INSERT INTO session_events (session_id, type, event_json, cursor, created_at)
       VALUES (?, ?, ?, (SELECT COALESCE(MAX(cursor), -1) + 1 FROM session_events WHERE session_id = ?), ?)`,
    );
    for (const { type, event } of events) {
      const result = insert.run(sessionId, type, JSON.stringify(event), sessionId, now);
      rows.push({
        id: result.lastInsertRowid as number,
        session_id: sessionId,
        type,
        event_json: JSON.stringify(event),
        cursor: result.lastInsertRowid as number,
        created_at: now,
      });
    }
    return rows;
  }

  public queryAfter(
    sessionId: string,
    afterCursor: number,
  ): EventRow[] {
    return this.db
      .prepare(
        `SELECT * FROM session_events
         WHERE session_id = ? AND cursor > ?
         ORDER BY cursor ASC`,
      )
      .all(sessionId, afterCursor) as EventRow[];
  }

  public all(sessionId: string): EventRow[] {
    return this.db
      .prepare(
        "SELECT * FROM session_events WHERE session_id = ? ORDER BY cursor ASC",
      )
      .all(sessionId) as EventRow[];
  }
}
