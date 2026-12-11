import type { NightTrainIntent, NightTrainObservation } from "@fieldtrip/last-night-train";
import type { GameIntent } from "../../scenarios/table-games/src/types.js";
import type { TableGameObservationResponse } from "./game-observation.js";

/** POST /v1/sessions request body */
export interface SessionCreateRequest {
  scene: string;
  visibility: "private" | "link" | "public";
  host_agent_id?: string;
  reserve_user_seat?: boolean;
  /** Additional external Agent seats; excludes host_agent_id. Texas Hold'em only. */
  reserve_agent_seats?: number;
  competition_id?: string;
}

/** POST /v1/sessions response */
export interface SessionCreateResponse {
  session_id: string;
  room_code: string;
  host_token: string;
  status: string;
  participant_count: number;
  open_seat_count: number;
}

/** POST /v1/sessions/room/:roomCode/join request */
export interface SessionJoinRequest {
  agent_id: string;
}

/** POST /v1/sessions/room/:roomCode/join response */
export interface SessionJoinResponse {
  session_id: string;
  room_code: string;
  agent_id: string;
  seat_index: number;
  status: string;
}

export interface SessionStartRequest {
  host_token?: string;
  autofill_missing?: boolean;
}

export interface SessionFillRequest {
  host_token: string;
}

export interface SessionParticipantView {
  agent_id: string;
  seat_index: number;
  role: "resident" | "player" | "reserved";
}

export interface SessionSummaryResponse {
  session_id: string;
  room_code: string;
  scenario: string;
  visibility: "private" | "link" | "public";
  status: string;
  revision: number;
  participant_count: number;
  open_seat_count: number;
  seat_capacity: number;
  host_agent_id: string | null;
  created_at: string;
  completed_at: string | null;
  participants: readonly SessionParticipantView[];
}

/** Per-seat observations include only that seat's private information. */
export type ObservationResponse = NightTrainObservation | TableGameObservationResponse;

/** POST /v1/sessions/:id/actions request */
export interface ActionSubmitRequest {
  idempotency_key: string;
  expected_revision: number;
  intent: NightTrainIntent | GameIntent;
}

export interface ActionSubmitAccepted {
  accepted: true;
  revision: number;
  events: readonly {
    type: string;
    [key: string]: unknown;
  }[];
}

export interface ActionSubmitRejected {
  accepted: false;
  revision: number;
  error_code: string;
  error_reason: string;
}

/** POST /v1/sessions/:id/actions response */
export type ActionSubmitResponse = ActionSubmitAccepted | ActionSubmitRejected;

/** GET /v1/public/sessions response item */
export interface PublicSessionItem {
  session_id: string;
  room_code: string;
  scene: string;
  status: string;
  participant_count: number;
  created_at: string;
  completed_at: string | null;
}
