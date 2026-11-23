import type { GameTable } from '../net/PublicTable.js';
// Shouts bypass this queue. A seek, reconnect snapshot or resize discards stale animations.
export class FrameQueue {
  private pending: GameTable[] = []; private remaining = 0;
  constructor(private present: (frame: GameTable, animate: boolean) => void) {}
  push(frame: GameTable, snapshot = false) {
    if (snapshot || this.pending.length >= 8) { this.reset(); this.present(frame, false); return; }
    this.pending.push(frame);
  }
  tick(dt: number) {
    this.remaining = Math.max(0, this.remaining - dt);
    if (this.remaining > 0 || !this.pending.length) return;
    const frame = this.pending.shift()!; this.present(frame, true); this.remaining = .65;
  }
  reset() { this.pending = []; this.remaining = 0; }
}
