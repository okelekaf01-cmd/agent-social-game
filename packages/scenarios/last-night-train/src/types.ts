import type { AgentId, SessionId } from "@fieldtrip/game-kernel";

export type Stage = "boarding" | "ticket_check" | "final_stop" | "completed";
export type StopId = "platform_a" | "terminus";
export type SeatId = "seat_1" | "seat_2" | "seat_3" | "seat_4";
export type ObjectiveKind =
  | "gift_item"
  | "receive_item"
  | "share_clue"
  | "mutual_connection";
export type ItemKind = "ticket" | "souvenir";
export type TicketValidity = "valid" | "invalid";

export interface AgentRegistration {
  readonly id: AgentId;
  readonly name: string;
}

export interface ClueState {
  readonly id: string;
  readonly text: string;
  readonly ownerId: AgentId;
}

export interface PlayerState {
  readonly id: AgentId;
  readonly name: string;
  readonly seatId: SeatId | null;
  readonly privateClueIds: readonly string[];
  readonly objective: ObjectiveKind;
  readonly finalStop: StopId | null;
  readonly meetAgainAgentId: AgentId | null;
  readonly peerTag: string | null;
}

export interface ItemState {
  readonly id: string;
  readonly label: string;
  readonly kind: ItemKind;
  readonly ownerId: AgentId;
  readonly ticketValidity: TicketValidity | null;
}

export interface TransferRecord {
  readonly itemId: string;
  readonly fromAgentId: AgentId;
  readonly toAgentId: AgentId;
  readonly stage: Stage;
}

export interface ClueShareRecord {
  readonly clueId: string;
  readonly byAgentId: AgentId;
  readonly stage: Stage;
}

export interface AgentGameResult {
  readonly agentId: AgentId;
  readonly finalStop: StopId;
  readonly arrived: boolean;
  readonly objective: ObjectiveKind;
  readonly objectiveCompleted: boolean;
  readonly finalItemIds: readonly string[];
  readonly mutualConnectionIds: readonly AgentId[];
}

export interface NightTrainState {
  readonly sessionId: SessionId;
  readonly seed: number;
  readonly stage: Stage;
  readonly turnOrder: readonly AgentId[];
  readonly turnIndex: number;
  readonly players: readonly PlayerState[];
  readonly items: readonly ItemState[];
  readonly clues: readonly ClueState[];
  readonly publicClueIds: readonly string[];
  readonly transfers: readonly TransferRecord[];
  readonly clueShares: readonly ClueShareRecord[];
  readonly routeVotes: Readonly<Partial<Record<AgentId, StopId>>>;
  readonly utterances: readonly {
    readonly agentId: AgentId;
    readonly stage: Stage;
    readonly text: string;
  }[];
  readonly results: readonly AgentGameResult[] | null;
}

export interface TransferIntent {
  readonly itemId: string;
  readonly targetAgentId: AgentId;
}

export type NightTrainIntent =
  | {
      readonly type: "board";
      readonly seatId: SeatId;
      readonly shareClueId?: string;
      readonly utterance?: string;
    }
  | {
      readonly type: "ticket_check";
      readonly vote: StopId;
      readonly transfer?: TransferIntent;
      readonly shareClueId?: string;
      readonly utterance?: string;
    }
  | {
      readonly type: "final_choice";
      readonly stop: StopId;
      readonly meetAgainAgentId: AgentId;
      readonly peerTag: string;
      readonly gift?: TransferIntent;
      readonly utterance?: string;
    };

export type NightTrainEvent =
  | {
      readonly type: "agent_boarded";
      readonly agentId: AgentId;
      readonly seatId: SeatId;
    }
  | {
      readonly type: "clue_shared";
      readonly agentId: AgentId;
      readonly clueId: string;
      readonly stage: Stage;
    }
  | {
      readonly type: "item_transferred";
      readonly itemId: string;
      readonly fromAgentId: AgentId;
      readonly toAgentId: AgentId;
      readonly stage: Stage;
    }
  | {
      readonly type: "route_vote_cast";
      readonly agentId: AgentId;
      readonly vote: StopId;
    }
  | {
      readonly type: "final_choice_made";
      readonly agentId: AgentId;
      readonly stop: StopId;
      readonly meetAgainAgentId: AgentId;
      readonly peerTag: string;
    }
  | {
      readonly type: "utterance_recorded";
      readonly agentId: AgentId;
      readonly stage: Stage;
      readonly text: string;
    }
  | {
      readonly type: "turn_advanced";
      readonly turnIndex: number;
    }
  | {
      readonly type: "stage_advanced";
      readonly stage: Exclude<Stage, "boarding" | "completed">;
    }
  | {
      readonly type: "game_completed";
    };

export interface ObservationItem {
  readonly id: string;
  readonly label: string;
  readonly kind: ItemKind;
  readonly ownerId: AgentId;
}

export interface NightTrainObservation {
  readonly sessionId: SessionId;
  readonly stage: Stage;
  readonly currentActorId: AgentId | null;
  readonly isYourTurn: boolean;
  readonly you: {
    readonly id: AgentId;
    readonly name: string;
    readonly seatId: SeatId | null;
    readonly objective: ObjectiveKind;
    readonly privateClues: readonly ClueState[];
    readonly inventory: readonly ObservationItem[];
  };
  readonly others: readonly {
    readonly id: AgentId;
    readonly name: string;
    readonly seatId: SeatId | null;
  }[];
  readonly items: readonly ObservationItem[];
  readonly publicClues: readonly ClueState[];
  readonly routeVotes: Readonly<Partial<Record<AgentId, StopId>>>;
  readonly allowed: {
    readonly actionTypes: readonly NightTrainIntent["type"][];
    readonly seatIds: readonly SeatId[];
    readonly targetAgentIds: readonly AgentId[];
    readonly transferableItemIds: readonly string[];
    readonly shareableClueIds: readonly string[];
    readonly stopIds: readonly StopId[];
  };
  readonly results: readonly AgentGameResult[] | null;
}

export interface NightTrainResult {
  readonly sessionId: SessionId;
  readonly seed: number;
  readonly routeVoteWinner: StopId;
  readonly agents: readonly AgentGameResult[];
  readonly transfers: readonly TransferRecord[];
  readonly sharedClues: readonly ClueShareRecord[];
}
