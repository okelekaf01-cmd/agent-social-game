import type Database from 'better-sqlite3';
import { HOLDEM_BIG_BLIND } from '../../scenarios/table-games/src/poker.js';

export function applyCompetitionSchema(db: Database.Database): void {
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS competitions (
        competition_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        game TEXT NOT NULL,
        season_id TEXT NOT NULL,
        rules_version TEXT NOT NULL,
        scoring_version TEXT NOT NULL,
        provisional_hands INTEGER NOT NULL CHECK (provisional_hands > 0),
        seat_count INTEGER NOT NULL CHECK (seat_count > 0),
        entry_open INTEGER NOT NULL CHECK (entry_open IN (0, 1)),
        is_public INTEGER NOT NULL CHECK (is_public IN (0, 1)),
        frozen_at TEXT,
        board_version INTEGER NOT NULL DEFAULT 0 CHECK (board_version >= 0)
      );
    `);
    const columns = db.prepare('PRAGMA table_info(sessions)').all() as { name: string }[];
    if (!columns.some(column => column.name === 'competition_id')) {
      db.exec('ALTER TABLE sessions ADD COLUMN competition_id TEXT REFERENCES competitions(competition_id)');
    }
    const agentColumns = db.prepare('PRAGMA table_info(agents)').all() as { name: string }[];
    if (!agentColumns.some(column => column.name === 'leaderboard_hidden')) {
      db.exec('ALTER TABLE agents ADD COLUMN leaderboard_hidden INTEGER NOT NULL DEFAULT 0 CHECK (leaderboard_hidden IN (0, 1))');
    }
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS competition_parameters_frozen
      BEFORE UPDATE ON competitions
      WHEN OLD.frozen_at IS NOT NULL AND (
        NEW.competition_id IS NOT OLD.competition_id OR NEW.frozen_at IS NOT OLD.frozen_at OR
        NEW.game IS NOT OLD.game OR NEW.season_id IS NOT OLD.season_id OR
        NEW.rules_version IS NOT OLD.rules_version OR NEW.scoring_version IS NOT OLD.scoring_version OR
        NEW.provisional_hands IS NOT OLD.provisional_hands OR NEW.seat_count IS NOT OLD.seat_count OR
        NEW.entry_open IS NOT OLD.entry_open OR NEW.is_public IS NOT OLD.is_public
      )
      BEGIN SELECT RAISE(ABORT, 'Competition parameters are frozen'); END;

      CREATE TRIGGER IF NOT EXISTS competition_session_source_immutable
      BEFORE UPDATE OF competition_id ON sessions WHEN NEW.competition_id IS NOT OLD.competition_id
      BEGIN SELECT RAISE(ABORT, 'Session competition source is immutable'); END;

      CREATE TABLE IF NOT EXISTS competition_rosters (
        session_id TEXT NOT NULL REFERENCES sessions(id),
        competition_id TEXT NOT NULL REFERENCES competitions(competition_id),
        rules_version TEXT NOT NULL,
        scoring_version TEXT NOT NULL,
        season_id TEXT NOT NULL,
        seat_id INTEGER NOT NULL,
        entrant_id TEXT NOT NULL REFERENCES agents(id),
        agent_id TEXT NOT NULL REFERENCES agents(id),
        owner_id TEXT NOT NULL REFERENCES player_accounts(profile_id),
        initial_stack INTEGER NOT NULL CHECK (initial_stack > 0),
        declared_config_version TEXT,
        frozen_at TEXT NOT NULL,
        PRIMARY KEY (session_id, seat_id),
        UNIQUE (session_id, owner_id),
        UNIQUE (session_id, entrant_id),
        UNIQUE (session_id, agent_id)
      );
      CREATE TABLE IF NOT EXISTS competition_hand_results (
        session_id TEXT NOT NULL,
        competition_id TEXT NOT NULL REFERENCES competitions(competition_id),
        seat_id INTEGER NOT NULL,
        entrant_id TEXT NOT NULL REFERENCES agents(id),
        final_revision INTEGER NOT NULL,
        final_cursor INTEGER NOT NULL,
        initial_stack INTEGER NOT NULL CHECK (initial_stack > 0),
        ending_stack INTEGER NOT NULL CHECK (ending_stack >= 0),
        net_chips INTEGER NOT NULL CHECK (net_chips = ending_stack - initial_stack),
        status TEXT NOT NULL CHECK (status IN ('valid', 'void')),
        completed_at TEXT NOT NULL,
        is_public_replay INTEGER NOT NULL CHECK (is_public_replay IN (0, 1)),
        PRIMARY KEY (session_id, seat_id),
        FOREIGN KEY (session_id, seat_id) REFERENCES competition_rosters(session_id, seat_id)
      );
      CREATE INDEX IF NOT EXISTS idx_competition_results_entrant_status
        ON competition_hand_results(competition_id, entrant_id, status);
      CREATE INDEX IF NOT EXISTS idx_competition_results_entrant_history
        ON competition_hand_results(competition_id, entrant_id, completed_at DESC, session_id DESC);
      CREATE INDEX IF NOT EXISTS idx_competition_results_identity
        ON competition_hand_results(entrant_id, competition_id);
      CREATE TABLE IF NOT EXISTS competition_table_voids (
        session_id TEXT PRIMARY KEY NOT NULL REFERENCES sessions(id),
        operator TEXT NOT NULL,
        reason TEXT NOT NULL,
        public_reason TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS competition_cursor_key (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        signing_key BLOB NOT NULL CHECK (length(signing_key) = 32)
      );
      INSERT INTO competition_cursor_key VALUES (1, randomblob(32)) ON CONFLICT(id) DO NOTHING;

      CREATE TRIGGER IF NOT EXISTS competition_identity_changed
      AFTER UPDATE OF display_name, leaderboard_hidden ON agents
      WHEN NEW.leaderboard_hidden IS NOT OLD.leaderboard_hidden OR
        (NEW.leaderboard_hidden = 0 AND NEW.display_name IS NOT OLD.display_name)
      BEGIN
        UPDATE competitions SET board_version=board_version+1
        WHERE competition_id IN (SELECT competition_id FROM competition_hand_results WHERE entrant_id=NEW.id);
      END;

      CREATE TRIGGER IF NOT EXISTS competition_replay_consent_immutable
      BEFORE UPDATE OF visibility ON sessions
      WHEN OLD.competition_id IS NOT NULL AND NEW.visibility IS NOT OLD.visibility
      BEGIN SELECT RAISE(ABORT, 'Competition replay visibility is fixed at room creation'); END;
    `);
  }).immediate();
}

/** Add profiles after the B/C schema. Old rows remain readable before reconciliation. */
export function applyCompetitionProfileSchema(db: Database.Database): void {
  db.transaction(() => {
    const columns = db.prepare('PRAGMA table_info(competition_hand_results)').all() as { name: string }[];
    if (columns.some(column => column.name === 'profile_recorded')) return;
    db.exec(`
      ALTER TABLE competition_hand_results ADD COLUMN
        big_blind INTEGER NOT NULL DEFAULT ${HOLDEM_BIG_BLIND} CHECK (big_blind > 0);
      ALTER TABLE competition_hand_results ADD COLUMN
        hand_won INTEGER GENERATED ALWAYS AS (net_chips > 0) VIRTUAL;
      ALTER TABLE competition_hand_results ADD COLUMN
        hand_non_losing INTEGER GENERATED ALWAYS AS (net_chips >= 0) VIRTUAL;
      ALTER TABLE competition_hand_results ADD COLUMN
        went_to_showdown INTEGER NOT NULL DEFAULT 0 CHECK (went_to_showdown IN (0, 1));
      ALTER TABLE competition_hand_results ADD COLUMN
        won_without_showdown INTEGER NOT NULL DEFAULT 0
        CHECK (won_without_showdown IN (0, 1) AND (won_without_showdown = 0 OR (went_to_showdown = 0 AND net_chips > 0)));
      ALTER TABLE competition_hand_results ADD COLUMN
        won_at_showdown INTEGER GENERATED ALWAYS AS (went_to_showdown = 1 AND net_chips > 0) VIRTUAL;
      ALTER TABLE competition_hand_results ADD COLUMN
        showdown_net_chips INTEGER GENERATED ALWAYS AS (CASE WHEN went_to_showdown = 1 THEN net_chips ELSE 0 END) VIRTUAL;
      ALTER TABLE competition_hand_results ADD COLUMN
        non_showdown_net_chips INTEGER GENERATED ALWAYS AS (net_chips - showdown_net_chips) VIRTUAL;
      ALTER TABLE competition_hand_results ADD COLUMN
        vpip INTEGER NOT NULL DEFAULT 0 CHECK (vpip IN (0, 1));
      ALTER TABLE competition_hand_results ADD COLUMN
        pfr INTEGER NOT NULL DEFAULT 0 CHECK (pfr IN (0, 1) AND pfr <= vpip);
      ALTER TABLE competition_hand_results ADD COLUMN
        postflop_aggressive_actions INTEGER NOT NULL DEFAULT 0 CHECK (postflop_aggressive_actions >= 0);
      ALTER TABLE competition_hand_results ADD COLUMN
        postflop_calls INTEGER NOT NULL DEFAULT 0 CHECK (postflop_calls >= 0);
      ALTER TABLE competition_hand_results ADD COLUMN
        profile_recorded INTEGER NOT NULL DEFAULT 0 CHECK (profile_recorded IN (0, 1));
    `);
  }).immediate();
}
