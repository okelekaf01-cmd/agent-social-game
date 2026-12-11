import type Database from 'better-sqlite3';

export function applySocialSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS table_portraits (
      profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id),
      rgb BLOB NOT NULL CHECK(length(rgb)=27648)
    );
    CREATE TABLE IF NOT EXISTS social_settings (
      profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id), avatar INTEGER NOT NULL DEFAULT 4,
      signature TEXT NOT NULL DEFAULT '', history_visibility TEXT NOT NULL DEFAULT 'friends',
      allow_messages INTEGER NOT NULL DEFAULT 1, allow_invites INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS social_blocks (
      owner_id TEXT NOT NULL REFERENCES player_profiles(id), target_id TEXT NOT NULL REFERENCES player_profiles(id),
      created_at TEXT NOT NULL, PRIMARY KEY(owner_id,target_id), CHECK(owner_id<>target_id)
    );
    CREATE TABLE IF NOT EXISTS social_agent_requests (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES player_profiles(id), agent_id TEXT NOT NULL REFERENCES agents(id),
      target_id TEXT NOT NULL REFERENCES player_profiles(id), purpose TEXT NOT NULL,
      client_key TEXT NOT NULL, model TEXT NOT NULL, provider TEXT NOT NULL, max_output_tokens INTEGER NOT NULL,
      context_json TEXT NOT NULL, context_chars INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL, expires_at TEXT NOT NULL, approved_at TEXT, updated_at TEXT NOT NULL,
      usage_json TEXT, error TEXT, UNIQUE(agent_id,client_key)
    );
    CREATE INDEX IF NOT EXISTS idx_social_requests_owner ON social_agent_requests(owner_id,created_at);
    CREATE TABLE IF NOT EXISTS social_messages (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
      sender_id TEXT NOT NULL REFERENCES player_profiles(id), recipient_id TEXT NOT NULL REFERENCES player_profiles(id),
      actor TEXT NOT NULL CHECK(actor IN ('owner','agent')), agent_id TEXT REFERENCES agents(id),
      text TEXT NOT NULL, client_key TEXT NOT NULL, request_id TEXT UNIQUE REFERENCES social_agent_requests(id),
      created_at TEXT NOT NULL, UNIQUE(sender_id,client_key), CHECK(sender_id<>recipient_id)
    );
    CREATE INDEX IF NOT EXISTS idx_social_messages_pair ON social_messages(sender_id,recipient_id,seq);
    CREATE TABLE IF NOT EXISTS social_reads (
      owner_id TEXT NOT NULL REFERENCES player_profiles(id), peer_id TEXT NOT NULL REFERENCES player_profiles(id),
      last_seq INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(owner_id,peer_id)
    );
  `);
  const columns=new Set((db.prepare('PRAGMA table_info(social_agent_requests)').all() as {name:string}[]).map(r=>r.name));
  for(const [name,type] of [['executor',"TEXT NOT NULL DEFAULT 'server'"],['lease_hash','TEXT'],['usage_source','TEXT']] as const){
    if(!columns.has(name))db.exec(`ALTER TABLE social_agent_requests ADD COLUMN ${name} ${type}`);
  }
  // Legacy server-executed approvals cannot be reused for owner-host inference.
  db.prepare("UPDATE social_agent_requests SET status='cancelled',error='已改为使用个人 Agent 宿主，请重新申请。' WHERE executor='server' AND status IN ('pending','approved','generating')").run();
}

