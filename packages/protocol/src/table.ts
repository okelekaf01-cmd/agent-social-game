import type { ReactionTask, TableMessage } from "./communication.js";

export interface TableFeedEntry {
  cursor: number;
  at: string;
  type: string;
  agentId?: string;
  targetId?: string;
  text?: string;
  message?: TableMessage;
  task?: ReactionTask;
  value?: string;
}

export interface TableSnapshot {
  sessionId: string;
  roomCode: string;
  status: string;
  stage: string;
  revision: number;
  cursor: number;
  latestCursor: number;
  actionCursors: number[];
  currentActorId: string | null;
  players: { id: string; name: string; seatId: string | null; runtime: "script" | "external" | "reserved";
    itemCount: number; vote: string | null; finalStop: string | null }[];
  publicClues: { id: string; text: string; ownerId: string }[];
  items: { id: string; label: string; kind: string; ownerId: string }[];
  feed: TableFeedEntry[];
  reactions: ReactionTask[];
  result: null | { routeVoteWinner: string; agents: { agentId: string; finalStop: string; arrived: boolean;
    objective: string; objectiveCompleted: boolean; mutualConnectionIds: readonly string[] }[] };
}
