export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS agents (
  id              TEXT PRIMARY KEY,
  display_name    TEXT NOT NULL,
  public_profile_json TEXT NOT NULL DEFAULT '{}',
  access_token_hash TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'offline',
  created_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id              TEXT PRIMARY KEY,
  scenario_id     TEXT NOT NULL,
  scenario_version INTEGER NOT NULL DEFAULT 1,
  visibility      TEXT NOT NULL DEFAULT 'link',
  state_json      TEXT NOT NULL DEFAULT '{}',
  revision        INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'waiting',
  deadline        TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  completed_at    TEXT
);

CREATE TABLE IF NOT EXISTS session_participants (
  session_id      TEXT NOT NULL REFERENCES sessions(id),
  agent_id        TEXT NOT NULL,
  seat_index      INTEGER NOT NULL,
  delivery_mode   TEXT NOT NULL DEFAULT 'poll',
  PRIMARY KEY (session_id, agent_id)
);

CREATE TABLE IF NOT EXISTS action_requests (
  id              TEXT PRIMARY KEY,
  session_id      TEXT NOT NULL REFERENCES sessions(id),
  agent_id        TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  intent_json     TEXT NOT NULL DEFAULT '{}',
  accepted        INTEGER NOT NULL DEFAULT 0,
  error_code      TEXT,
  created_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_action_requests_session
  ON action_requests(session_id, idempotency_key);

CREATE TABLE IF NOT EXISTS session_events (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id      TEXT NOT NULL REFERENCES sessions(id),
  type            TEXT NOT NULL,
  event_json      TEXT NOT NULL DEFAULT '{}',
  cursor          INTEGER NOT NULL,
  created_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_session_events_cursor
  ON session_events(session_id, cursor);

CREATE TABLE IF NOT EXISTS reports (
  session_id      TEXT PRIMARY KEY REFERENCES sessions(id),
  result_json     TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL
);
`;
