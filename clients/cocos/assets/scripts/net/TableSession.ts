import type { GameKind, GameTable, GameView, GameFeed } from './PublicTable.js';
import { readTable } from './TableClient.ts';
export interface TableCallbacks {
  frame(table: GameTable, snapshot: boolean): void;
  // Feed-only updates bypass the board animation queue, including HTTP catch-up.
  feed?(table: GameTable): void;
  shout(actor: string, text: string, reply: boolean): void;
  connection(connected: boolean, error: string): void;
}
// A scene owns one instance. The transport never depends on Cocos nodes or animation timing.
export class TableSession {
  private abort = new AbortController(); private stream: EventSource | null = null;
  private poll: ReturnType<typeof setInterval> | null = null; private table: GameTable | null = null;
  private reading = false; private disposed = false;
  constructor(private kind: GameKind, private id: string, private callbacks: TableCallbacks) {}
  async start() {
    this.poll = setInterval(() => { void this.refresh(); }, 4000);
    await this.refresh();
  }
  private connect() {
    if (this.disposed || this.stream || !this.table || this.finished(this.table)) return;
    const stream = this.stream = new EventSource(`/v1/sessions/${encodeURIComponent(this.id)}/events?after=${this.table.cursor}`);
    stream.onopen = () => { if (!this.disposed) this.callbacks.connection(true, ''); };
    stream.onerror = () => { if (!this.disposed) { stream.close(); this.stream = null; this.callbacks.connection(false, '连接中断，正在恢复…'); void this.refresh(); } };
    stream.onmessage = event => {
      if (this.disposed || !this.table) return;
      try {
        const row = JSON.parse(event.data) as { cursor: number; type: string; event_json: string; created_at?: string };
        if (row.cursor <= this.table.cursor) return;
        const data = JSON.parse(row.event_json);
        const at = row.created_at ?? new Date().toISOString();
        this.table.cursor = row.cursor; this.table.latestCursor = row.cursor;
        if (row.type === 'game_updated') {
          const view = data.view as GameView;
          this.table = { ...this.table, ...view, revision: data.revision, turnDeadline: data.turnDeadline ?? null,
            status: view.stage === 'completed' ? 'completed' : 'in_progress' };
          if (view.stage === 'completed') void this.refresh();
          this.table.feed.push(...(data.feed || []).map((feed: GameFeed) => ({ ...feed, cursor: row.cursor, at })));
          this.callbacks.frame(structuredClone(this.table), false);
        } else if (row.type === 'command_committed') {
          this.table.actionCursors.push(row.cursor);
          this.callbacks.frame(structuredClone(this.table), false);
        } else if (row.type === 'table_message') {
          const m = data.message;
          if (m.kind === 'shout' || m.kind === 'reply') {
            this.table.feed.push({ type: m.kind, actorId: m.agent_id, text: m.text, cursor: row.cursor, at });
            this.callbacks.feed?.(structuredClone(this.table));
            this.callbacks.shout(m.agent_id, m.text, m.kind === 'reply');
          }
        }
      } catch (error) { console.error('Invalid public event', error); void this.refresh(); }
    };
    stream.addEventListener('completed', () => { void this.refresh(); });
  }
  private finished(table: GameTable) { return table.status === 'cancelled' || table.status === 'completed' && (!table.postgameUntil || Date.now() >= Date.parse(table.postgameUntil)); }
  async refresh() {
    if (this.disposed || this.reading) return;
    this.reading = true;
    try {
      const next = await readTable(this.id, AbortSignal.any([this.abort.signal, AbortSignal.timeout(10_000)]));
      if (this.disposed) return;
      if (next.kind !== this.kind) throw new Error('房间与当前游戏不匹配。');
      // Ignore an HTTP response overtaken by newer streamed events.
      if (!this.table || next.cursor >= this.table.cursor) {
        const changed = !this.table || next.revision !== this.table.revision || next.status !== this.table.status || next.nextRoomCode !== this.table.nextRoomCode || next.postgameUntil !== this.table.postgameUntil;
        const snapshot = !this.table || next.revision > this.table.revision + 1;
        this.table = next;
        if (changed) this.callbacks.frame(structuredClone(next), snapshot);
        this.callbacks.feed?.(structuredClone(next));
      }
      this.callbacks.connection(true, '');
      this.connect();
      if (this.finished(next)) { this.stream?.close(); this.stream = null; } // Keep polling for a host-created next room.
    } catch (error) { if (!this.disposed) this.callbacks.connection(false, (error as Error).message); }
    finally { this.reading = false; }
  }
  dispose() { this.disposed = true; this.abort.abort(); this.stream?.close(); if (this.poll) clearInterval(this.poll); }
}
