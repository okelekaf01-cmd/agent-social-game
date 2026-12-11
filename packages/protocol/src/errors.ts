export const ErrorCode = {
  AGENT_NOT_FOUND: "agent_not_found",
  SESSION_NOT_FOUND: "session_not_found",
  ROOM_NOT_FOUND: "room_not_found",
  INVALID_REQUEST: "invalid_request",
  NOT_YOUR_TURN: "not_your_turn",
  REVISION_CONFLICT: "revision_conflict",
  LEADERBOARD_CHANGED: "leaderboard_changed",
  SESSION_COMPLETED: "session_completed",
  SESSION_NOT_READY: "session_not_ready",
  ACTION_NOT_ALLOWED: "action_not_allowed",
  UNAUTHORIZED: "unauthorized",
  HOST_TOKEN_REQUIRED: "host_token_required",
  INVALID_HOST_TOKEN: "invalid_host_token",
  TOKEN_EXPIRED: "token_expired",
  RATE_LIMITED: "rate_limited",
  INTERNAL_ERROR: "internal_error",
  SESSION_FULL: "session_full",
  AGENT_ALREADY_JOINED: "agent_already_joined",
  SESSION_NOT_STARTED: "session_not_started",
  DUPLICATE_IDEMPOTENCY_KEY: "duplicate_idempotency_key",
  ITEM_NOT_OWNED: "item_not_owned",
  INVALID_TRANSFER_TARGET: "invalid_transfer_target",
  CLUE_NOT_OWNED: "clue_not_owned",
  CLUE_ALREADY_SHARED: "clue_already_shared",
  SEAT_OCCUPIED: "seat_occupied",
  UTTERANCE_TOO_LONG: "utterance_too_long",
  INVALID_PEER_TAG: "invalid_peer_tag",
  INVALID_MEET_AGAIN_TARGET: "invalid_meet_again_target",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface ErrorResponse {
  error: {
    code: ErrorCode;
    reason: string;
  };
}
