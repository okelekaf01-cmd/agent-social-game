import type { GameObservation, GameFeed } from "../../scenarios/table-games/src/types.js";

/** Decision constraints for the observing seat, without hidden table state. */
export interface PokerBettingConstraints {
  /** Raise intent.amount is the seat's total bet in this betting street. */
  raiseAmountMeaning: "total_bet_this_street";
  /** Chips actually paid by a call, capped by the seat's remaining stack. */
  callCost: number;
  /** Inclusive integer range for a full raise; null when raise is unavailable. */
  minRaiseTo: number | null;
  maxRaiseTo: number | null;
  /** Total bet after a legal all_in; null when all_in is unavailable. */
  allInTo: number | null;
}

/** Authorized observation enriched for Agent decision tools. */
export interface TableGameObservationResponse extends GameObservation {
  sessionId: string;
  postgameUntil?: string | null;
  status: "waiting" | "in_progress" | "completed" | "cancelled";
  revision: number;
  /** Current table action deadline as ISO 8601; null outside active play. */
  deadline: string | null;
  /** Server-computed milliseconds left when this observation was sent. Subtract transport and execution time. */
  actionRemainingMs?: number | null;
  /** Human-readable poker cards, using ranks 2..A and suits ♠♥♣♦. */
  cards?: { hole: string[]; board: string[] };
  betting?: PokerBettingConstraints;
  /** Public rule events for the hand in Hold'em, or the latest 40 events in Werewolf. */
  publicHistory?: (GameFeed & { cursor: number; at: string })[];
}
