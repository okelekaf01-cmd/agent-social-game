export type Visibility = "private" | "link" | "public";
export type SessionStatus = "waiting" | "in_progress" | "completed";

export interface PublicSession {
  readonly session_id: string;
  readonly scene: string;
  readonly status: SessionStatus;
  readonly participant_count: number;
  readonly created_at: string;
  readonly completed_at: string | null;
}

export interface SessionSummary extends PublicSession {
  readonly visibility: Visibility;
  readonly revision: number;
}

export interface EventRow {
  readonly id: number;
  readonly session_id: string;
  readonly type: "scenario_event" | "command_committed" | string;
  readonly event_json: string;
  readonly cursor: number;
  readonly created_at: string;
}

export interface ScenarioEvent {
  readonly type: string;
  readonly agentId?: string;
  readonly seatId?: string;
  readonly clueId?: string;
  readonly itemId?: string;
  readonly fromAgentId?: string;
  readonly toAgentId?: string;
  readonly vote?: string;
  readonly stop?: string;
  readonly meetAgainAgentId?: string;
  readonly peerTag?: string;
  readonly stage?: string;
  readonly text?: string;
}

export interface DisplayEvent {
  readonly cursor: number;
  readonly createdAt: string;
  readonly event: ScenarioEvent;
}

export interface GameReport {
  readonly session_id: string;
  readonly seed: number;
  readonly route_vote_winner: string;
  readonly agents: readonly {
    readonly agent_id: string;
    readonly final_stop: string;
    readonly arrived: boolean;
    readonly objective: string;
    readonly objective_completed: boolean;
    readonly final_item_ids: readonly string[];
    readonly mutual_connection_ids: readonly string[];
  }[];
}

export interface GameMode {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly players: string;
  readonly duration: string;
  readonly eyebrow: string;
  readonly tone: "amber" | "violet" | "red";
  readonly available: boolean;
  readonly description: string;
}
