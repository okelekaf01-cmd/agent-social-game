import type Database from "better-sqlite3";
import { randomBytes } from "node:crypto";
import { applySocialSchema } from './social-schema.js';
import { applyCompetitionProfileSchema, applyCompetitionSchema } from './competition-schema.js';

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
  room_code       TEXT NOT NULL UNIQUE,
  scenario_id     TEXT NOT NULL,
  scenario_version INTEGER NOT NULL DEFAULT 1,
  visibility      TEXT NOT NULL DEFAULT 'link',
  state_json      TEXT NOT NULL DEFAULT '{}',
  revision        INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'waiting',
  seat_capacity   INTEGER NOT NULL DEFAULT 4,
  host_agent_id   TEXT,
  host_token_hash TEXT NOT NULL,
  deadline        TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  completed_at    TEXT
);

CREATE TABLE IF NOT EXISTS session_participants (
  session_id      TEXT NOT NULL REFERENCES sessions(id),
  agent_id        TEXT NOT NULL,
  seat_index      INTEGER NOT NULL,
  delivery_mode   TEXT NOT NULL DEFAULT 'poll',
  role            TEXT NOT NULL DEFAULT 'resident',
  PRIMARY KEY (session_id, agent_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_session_participants_seat
  ON session_participants(session_id, seat_index);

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

CREATE TABLE IF NOT EXISTS table_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  agent_id TEXT NOT NULL REFERENCES agents(id),
  kind TEXT NOT NULL CHECK(kind IN ('shout', 'reply')),
  parent_id TEXT REFERENCES table_messages(id),
  stage TEXT NOT NULL,
  text TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(session_id, agent_id, idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_shout_per_stage
  ON table_messages(session_id, agent_id, stage) WHERE kind = 'shout';
CREATE TABLE IF NOT EXISTS reaction_tasks (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  message_id TEXT NOT NULL REFERENCES table_messages(id),
  agent_id TEXT NOT NULL REFERENCES agents(id),
  status TEXT NOT NULL CHECK(status IN ('queued', 'running', 'replied', 'silent', 'expired')),
  deadline TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  result_json TEXT,
  UNIQUE(message_id, agent_id)
);
CREATE INDEX IF NOT EXISTS idx_reaction_queue ON reaction_tasks(agent_id, status, deadline);
`;

function hasColumn(db: Database.Database, table: string, column: string): boolean {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return columns.some((entry) => entry.name === column);
}

function hasIndex(db: Database.Database, indexName: string): boolean {
  const row = db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?",
    )
    .get(indexName);
  return row !== undefined;
}

function allocateLegacyRoomCode(db: Database.Database): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const bytes = randomBytes(4);
    const candidate = Array.from(
      bytes,
      (value) => alphabet[value % alphabet.length],
    ).join("");
    const existing = db
      .prepare("SELECT 1 FROM sessions WHERE room_code = ?")
      .get(candidate);
    if (existing === undefined) {
      return candidate;
    }
  }
  throw new Error("Unable to allocate a room code while migrating legacy sessions.");
}

export function applySchemaMigrations(db: Database.Database): void {
  db.exec(SCHEMA_SQL);
  db.exec(`CREATE TABLE IF NOT EXISTS agent_presence (
    agent_id TEXT PRIMARY KEY REFERENCES agents(id), state TEXT NOT NULL CHECK(state IN ('recent', 'waiting', 'offline')),
    last_seen_at TEXT NOT NULL, session_id TEXT REFERENCES sessions(id)
  )`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_pairings (
      id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES player_profiles(id),
      invite_hash TEXT NOT NULL UNIQUE, claim_hash TEXT, agent_id TEXT REFERENCES agents(id), runtime TEXT,
      verification_code TEXT NOT NULL, credential_hash TEXT, expires_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('invited', 'claimed', 'approved', 'rejected', 'expired', 'cancelled', 'revoked')),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_pairings_owner ON agent_pairings(profile_id);
    CREATE TABLE IF NOT EXISTS agent_connections (
      profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id), agent_id TEXT NOT NULL UNIQUE REFERENCES agents(id),
      runtime TEXT NOT NULL, credential_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
      checked_at TEXT, challenge_hash TEXT, challenge_deadline TEXT
    );
    CREATE TABLE IF NOT EXISTS player_profiles (
      id TEXT PRIMARY KEY, display_name TEXT NOT NULL, agent_id TEXT NOT NULL UNIQUE REFERENCES agents(id),
      token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS player_tables (
      session_id TEXT PRIMARY KEY REFERENCES sessions(id), profile_id TEXT NOT NULL REFERENCES player_profiles(id),
      agent_id TEXT NOT NULL REFERENCES agents(id)
    );
    CREATE TABLE IF NOT EXISTS table_private_frames (
      session_id TEXT NOT NULL REFERENCES sessions(id), revision INTEGER NOT NULL, state_json TEXT NOT NULL,
      PRIMARY KEY (session_id, revision)
    );
    CREATE TABLE IF NOT EXISTS player_accounts (
      profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id),
      username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS player_logins (
      token_hash TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES player_accounts(profile_id),
      expires_at TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_player_logins_owner ON player_logins(profile_id);
    CREATE TABLE IF NOT EXISTS social_recommendations (
      id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES player_profiles(id),
      agent_id TEXT NOT NULL REFERENCES agents(id), target_profile_id TEXT NOT NULL REFERENCES player_profiles(id),
      target_agent_id TEXT NOT NULL REFERENCES agents(id), session_id TEXT NOT NULL REFERENCES sessions(id),
      reason TEXT NOT NULL, dismissed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
      UNIQUE (agent_id, target_profile_id, session_id)
    );
    CREATE INDEX IF NOT EXISTS idx_social_recommendations_owner ON social_recommendations(profile_id, created_at);
    CREATE TABLE IF NOT EXISTS friendships (
      id TEXT PRIMARY KEY, low_id TEXT NOT NULL REFERENCES player_accounts(profile_id),
      high_id TEXT NOT NULL REFERENCES player_accounts(profile_id), requested_by TEXT NOT NULL REFERENCES player_accounts(profile_id),
      status TEXT NOT NULL CHECK(status IN ('pending','accepted','declined','removed')),
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(low_id, high_id), CHECK(low_id < high_id)
    );
    CREATE TABLE IF NOT EXISTS friend_game_invites (
      id TEXT PRIMARY KEY, sender_id TEXT NOT NULL REFERENCES player_accounts(profile_id),
      recipient_id TEXT NOT NULL REFERENCES player_accounts(profile_id), session_id TEXT NOT NULL REFERENCES sessions(id),
      status TEXT NOT NULL CHECK(status IN ('pending','accepted','declined')),
      created_at TEXT NOT NULL, expires_at TEXT NOT NULL, UNIQUE(sender_id, recipient_id, session_id)
    );
    CREATE INDEX IF NOT EXISTS idx_friend_invites_recipient ON friend_game_invites(recipient_id, created_at);
  `);

  applySocialSchema(db);
  if (!hasColumn(db, "sessions", "room_code")) {
    db.exec("ALTER TABLE sessions ADD COLUMN room_code TEXT");
  }
  const sessionsWithoutRoomCode = db
    .prepare("SELECT id FROM sessions WHERE room_code IS NULL OR room_code = ''")
    .all() as Array<{ id: string }>;
  const updateRoomCode = db.prepare("UPDATE sessions SET room_code = ? WHERE id = ?");
  for (const session of sessionsWithoutRoomCode) {
    updateRoomCode.run(allocateLegacyRoomCode(db), session.id);
  }
  if (!hasIndex(db, "idx_sessions_room_code")) {
    db.exec("CREATE UNIQUE INDEX idx_sessions_room_code ON sessions(room_code)");
  }
  if (!hasColumn(db, "sessions", "seat_capacity")) {
    db.exec("ALTER TABLE sessions ADD COLUMN seat_capacity INTEGER NOT NULL DEFAULT 4");
  }
  if (!hasColumn(db, "sessions", "host_agent_id")) {
    db.exec("ALTER TABLE sessions ADD COLUMN host_agent_id TEXT");
  }
  if (!hasColumn(db, "sessions", "host_token_hash")) {
    db.exec("ALTER TABLE sessions ADD COLUMN host_token_hash TEXT");
    db.exec("UPDATE sessions SET host_token_hash = 'legacy_session' WHERE host_token_hash IS NULL");
  }
  if (!hasColumn(db, "session_participants", "role")) {
    db.exec("ALTER TABLE session_participants ADD COLUMN role TEXT NOT NULL DEFAULT 'resident'");
  }
  if (!hasIndex(db, "idx_session_participants_seat")) {
    db.exec("CREATE UNIQUE INDEX idx_session_participants_seat ON session_participants(session_id, seat_index)");
  }
  applyCompetitionSchema(db);
  applyCompetitionProfileSchema(db);
}
