import { describe, expect, it } from 'vitest';
import { seatMatchesFrame } from '../clients/cocos/assets/scripts/net/SeatViewGuard.js';
import type { GameTable } from '../clients/cocos/assets/scripts/net/PublicTable.js';
import type { SeatView } from '../clients/cocos/assets/scripts/net/SeatView.js';
const table: GameTable = { kind: 'texas-holdem', sessionId: 'ses_a', roomCode: 'ABC123', revision: 5,
  status: 'active', cursor: 20, latestCursor: 30, actionCursors: [], feed: [], reactions: [], stage: 'flop',
  players: [{ id: 'mine', name: 'Owner', alive: true, action: '等待' }], actorId: 'mine', board: [1, 2, 3],
  pot: 100, dealer: 0, highBet: 20, day: 0, votes: {}, speech: null, winner: null, pots: [] };
const seat: SeatView = { sessionId: 'ses_a', agentId: 'mine', name: 'Owner', cursor: 20, revision: 5,
  isYourTurn: true, allowedActions: ['call'], hole: [4, 5] };
describe('private hand display guard', () => {
  it('rejects late owner responses after a seek or a room/identity change', () => {
    expect(seatMatchesFrame(seat, table, 'mine', true)).toBe(true);
    expect(seatMatchesFrame(seat, { ...table, revision: 4 }, 'mine', false)).toBe(false);
    expect(seatMatchesFrame(seat, { ...table, cursor: 19 }, 'mine', true)).toBe(false);
    expect(seatMatchesFrame(seat, { ...table, sessionId: 'ses_b' }, 'mine', false)).toBe(false);
    expect(seatMatchesFrame(seat, table, 'other', false)).toBe(false);
    expect(seatMatchesFrame(seat, { ...table, players: [] }, 'mine', false)).toBe(false);
  });
  it('allows live communications to advance cursor without inventing a new private game version', () => {
    expect(seatMatchesFrame(seat, { ...table, cursor: 25 }, 'mine', false)).toBe(true);
    expect(table.players[0]).not.toHaveProperty('hole');
  });
});
