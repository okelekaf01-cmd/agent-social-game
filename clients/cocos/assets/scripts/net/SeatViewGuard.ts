import type { GameTable } from './PublicTable.js';
import type { SeatView } from './SeatView.js';

/** Async owner data must still belong to the currently displayed public projection. */
export function seatMatchesFrame(seat: SeatView, table: GameTable, agentId: string, replay: boolean): boolean {
  return seat.sessionId === table.sessionId && seat.agentId === agentId &&
    table.players.some(player => player.id === agentId) && seat.revision === table.revision &&
    (!replay || seat.cursor === table.cursor);
}
