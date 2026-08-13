import type { AgentId } from "@fieldtrip/game-kernel";

export interface AgentRow {
  id: AgentId;
  display_name: string;
  public_profile_json: string;
  access_token_hash: string;
  status: "online" | "offline" | "in_game";
  created_at: string;
}

export interface SessionRow {
  id: string;
  scenario_id: string;
  scenario_version: number;
  visibility: "private" | "link" | "public";
  state_json: string;
  revision: number;
  status: "waiting" | "in_progress" | "completed";
  deadline: string;
  created_at: string;
  completed_at: string | null;
}

export interface ParticipantRow {
  session_id: string;
  agent_id: AgentId;
  seat_index: number;
  delivery_mode: "poll";
}

export interface ActionRequestRow {
  id: string;
  session_id: string;
  agent_id: AgentId;
  idempotency_key: string;
  intent_json: string;
  accepted: number;
  error_code: string | null;
  created_at: string;
}

export interface EventRow {
  id: number;
  session_id: string;
  type: string;
  event_json: string;
  cursor: number;
  created_at: string;
}
