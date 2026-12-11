export type GameKind = "texas-holdem" | "werewolf";
export const HOUSE_PLAYERS = ["mochi", "atlas", "june", "noctis", "pip", "sage", "nova", "echo", "rune"].map((id) => ({ id, name: id[0]!.toUpperCase() + id.slice(1) }));
export interface RosterPlayer { id: string; name: string }
export type PokerIntent = { type: "fold" } | { type: "check" } | { type: "call" } | { type: "all_in" } | { type: "raise"; amount: number };
export type PokerStreet = "preflop" | "flop" | "turn" | "river";
export interface PokerActionRecord {
  type: PokerIntent["type"];
  /** Chips newly committed by this action, before any uncalled bet is returned. */
  chipsAdded: number;
  /** The seat's total bet in this street immediately after the action. */
  streetBet: number;
  /** Wall-clock time from the server opening the turn to recording the action. */
  elapsedMs?: number;
  source?: "player" | "script" | "timeout";
}
export interface GameFeed {
  timedOut?: boolean;
  type: "action" | "speech" | "system" | "shout" | "reply";
  text: string;
  actorId?: string;
  street?: PokerStreet;
  pokerAction?: PokerActionRecord;
}
export type WolfIntent = { type: "wolf_kill" | "inspect" | "shoot" | "vote"; targetId: string | null }
  | { type: "witch"; save: boolean; poisonId: string | null } | { type: "speak"; text: string };
export type GameIntent = PokerIntent | WolfIntent;
export interface PokerPlayer extends RosterPlayer { hole: number[]; stack: number; bet: number; contributed: number; folded: boolean; actedAtBet: number | null; action: string }
export interface PokerPot { amount: number; winnerIds: string[] }
export interface PokerState {
  kind: "texas-holdem"; seed: number; stage: PokerStreet | "completed";
  players: PokerPlayer[]; deck: number[]; board: number[]; dealer: number; actorIndex: number;
  pending: string[]; highBet: number; minRaise: number; pots: PokerPot[]; showdown: boolean;
}
export type WolfRole = "wolf" | "villager" | "seer" | "witch" | "hunter";
export interface WolfPlayer extends RosterPlayer { role: WolfRole; alive: boolean; diedBy: string | null }
export interface WolfState {
  kind: "werewolf"; seed: number; stage: "night" | "speech" | "vote" | "pk_speech" | "pk_vote" | "hunter" | "completed";
  day: number; players: WolfPlayer[]; queue: string[]; nightStep: "wolves" | "seer" | "witch";
  kills: Record<string, string | null>; victimId: string | null; save: boolean; poisonId: string | null;
  antidote: boolean; poison: boolean; findings: Record<string, "wolf" | "good">;
  votes: Record<string, string | null>; revealedVotes: Record<string, string | null>; tiedIds: string[];
  resume: "speech" | "next_night"; winner: "village" | "wolves" | null; speech: { actorId: string; text: string } | null;
}
export type GameState = PokerState | WolfState;
export interface PublicPlayer extends RosterPlayer {
  alive: boolean; action: string; stack?: number; bet?: number; folded?: boolean;
  hole?: number[]; handName?: string; role?: WolfRole; payout?: number;
}
export interface GameView {
  kind: GameKind; stage: string; players: PublicPlayer[]; actorId: string | null; board: number[];
  pot: number; dealer: number | null; highBet: number; day: number;
  votes: Record<string, string | null>; speech: { actorId: string; text: string } | null;
  winner: string | null; pots: PokerPot[];
}
export interface GameTable extends GameView {
  turnDeadline?: string | null;
  serverNow?: string;
  postgameUntil?: string | null;
  nextRoomCode?: string | null;
  sessionId: string; roomCode: string; revision: number; status: string;
  cursor: number; latestCursor: number; actionCursors: number[]; feed: (GameFeed & { cursor: number; at: string })[];
  reactions: { id: string; agent_id: string; status: string }[];
}
export interface GameObservation {
  game: GameView; yourId: string; isYourTurn: boolean; allowedActions: string[];
  hole?: number[]; toCall?: number; minRaiseTo?: number; canRaise?: boolean;
  role?: WolfRole; teammates?: string[]; findings?: Record<string, "wolf" | "good">;
  victimId?: string | null; antidote?: boolean; poison?: boolean; nightStep?: string; targets?: string[];
}
export class RuleError extends Error {}
