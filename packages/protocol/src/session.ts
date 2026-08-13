import type { NightTrainIntent, NightTrainObservation } from "@fieldtrip/last-night-train";

/** POST /v1/sessions request body */
export interface SessionCreateRequest {
  scene: string;
  visibility: "private" | "link" | "public";
}

/** POST /v1/sessions response */
export interface SessionCreateResponse {
  session_id: string;
  status: string;
}

/** POST /v1/sessions/:id/join request */
export interface SessionJoinRequest {
  agent_id: string;
}

/** POST /v1/sessions/:id/join response */
export interface SessionJoinResponse {
  session_id: string;
  agent_id: string;
  participant_token: string;
}

/** Observation is projected through the protocol.
 *  The shape mirrors NightTrainObservation but never leaks internal types
 *  like ticketValidity or other agents' private clues. */
export type ObservationResponse = NightTrainObservation;

/** POST /v1/sessions/:id/actions request */
export interface ActionSubmitRequest {
  idempotency_key: string;
  expected_revision: number;
  intent: NightTrainIntent;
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
  scene: string;
  status: string;
  participant_count: number;
  created_at: string;
  completed_at: string | null;
}
