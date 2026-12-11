import type Database from 'better-sqlite3';
import type { CompetitionList } from '@fieldtrip/protocol';
import type { PokerIntent, PokerState } from '../../scenarios/table-games/src/types.js';
import type { Clock } from './clock.js';
import type { SessionRow } from './db-types.js';
import { PairingRepo } from './pairing-repo.js';
import { PlayerRepo } from './player-repo.js';
import { PresenceRepo } from './presence-repo.js';

export const INTERNAL_HOLDEM_COMPETITION = 'holdem-test-net-v1';
export const OPEN_HOLDEM_COMPETITION = 'holdem-open-s0-v1';

interface CompetitionRow {
  competition_id: string;
  title: string;
  game: string;
  season_id: string;
  rules_version: string;
  scoring_version: string;
  provisional_hands: number;
  seat_count: number;
  entry_open: number;
  is_public: number;
  board_version: number;
}

interface EntrantTotals {
  entrantId: string;
  displayName: string;
  hands: bigint;
  netChips: bigint;
  bigBlind: bigint;
  winHands: bigint;
  nonLosingHands: bigint;
  foldWinHands: bigint;
  nonShowdownNetChips: bigint;
  showdownHands: bigint;
  showdownWinHands: bigint;
  showdownNetChips: bigint;
  vpipHands: bigint;
  pfrHands: bigint;
  postflopAggressiveActions: bigint;
  postflopCalls: bigint;
}

interface HistoryRow {
  completedAt: string;
  netChips: number;
  status: 'valid' | 'void';
  publicSessionId: string | null;
  finalCursor: number;
  publicReason: string | null;
  wentToShowdown: number;
  wonWithoutShowdown: number;
}

interface FrozenSeat {
  seat_id: number;
  agent_id: string;
  owner_id: string;
  initial_stack: number;
}

interface RosterRow extends FrozenSeat {
  competition_id: string;
  entrant_id: string;
}

interface HandResult {
  session_id: string;
  competition_id: string;
  seat_id: number;
  entrant_id: string;
  final_revision: number;
  final_cursor: number;
  initial_stack: number;
  ending_stack: number;
  net_chips: number;
  status: 'valid' | 'void';
  completed_at: string;
  is_public_replay: number;
}

interface BettingStats {
  vpip: number;
  pfr: number;
  postflop_aggressive_actions: number;
  postflop_calls: number;
}

interface HandProfile extends BettingStats {
  big_blind: number;
  went_to_showdown: number;
  won_without_showdown: number;
}

function countBettingAction(stats: BettingStats, before: PokerState, actor: PokerState['players'][number], intent: PokerIntent): void {
  if (intent.type === 'check' || intent.type === 'fold') return;
  // The engine uses 'raise' both for an opening bet and for raising an existing bet.
  const raises = intent.type === 'raise' || (intent.type === 'all_in' && actor.bet + actor.stack > before.highBet);
  if (before.stage === 'preflop') {
    stats.vpip = 1;
    if (raises) stats.pfr = 1;
  } else if (raises) {
    stats.postflop_aggressive_actions++;
  } else {
    stats.postflop_calls++;
  }
}

export class CompetitionRepo {
  readonly players: PlayerRepo;
  readonly pairings: PairingRepo;
  readonly presence: PresenceRepo;

  constructor(private readonly db: Database.Database, private readonly clock: Clock, readonly internalEnabled = false,
    private readonly openEnabled = false) {
    this.players = new PlayerRepo(db, clock);
    this.pairings = new PairingRepo(db, clock);
    this.presence = new PresenceRepo(db, clock);
    if (internalEnabled) {
      db.prepare(`
        INSERT INTO competitions (competition_id, title, game, season_id, rules_version, scoring_version,
          provisional_hands, seat_count, entry_open, is_public)
        VALUES (?, '内部德州测试赛', 'texas-holdem', 'internal-01', 'holdem-v1', 'test-net-v1', 5, 6, 1, 0)
        ON CONFLICT(competition_id) DO NOTHING
      `).run(INTERNAL_HOLDEM_COMPETITION);
    }
    if (openEnabled) {
      db.prepare(`
        INSERT INTO competitions (competition_id, title, game, season_id, rules_version, scoring_version,
          provisional_hands, seat_count, entry_open, is_public)
        VALUES (?, '德州开放赛 · S0 先锋赛季', 'texas-holdem', 's0-pioneer', 'holdem-v1', 'ev-profile-v1', 5, 6, 1, 1)
        ON CONFLICT(competition_id) DO NOTHING
      `).run(OPEN_HOLDEM_COMPETITION);
    }
  }

  available(id: string): CompetitionRow | undefined {
    if ((this.internalEnabled && id === INTERNAL_HOLDEM_COMPETITION) || (this.openEnabled && id === OPEN_HOLDEM_COMPETITION)) {
      return this.forRoom(id);
    }
  }

  forRoom(id: string): CompetitionRow | undefined {
    if (id !== OPEN_HOLDEM_COMPETITION && !(this.internalEnabled && id === INTERNAL_HOLDEM_COMPETITION)) return undefined;
    return this.db.prepare('SELECT * FROM competitions WHERE competition_id=?').get(id) as CompetitionRow | undefined;
  }

  readable(id: string): CompetitionRow | undefined {
    if (id === INTERNAL_HOLDEM_COMPETITION) return this.available(id);
    return this.db.prepare('SELECT * FROM competitions WHERE competition_id=? AND is_public=1').get(id) as CompetitionRow | undefined;
  }

  readSnapshot<T>(read: () => T): T {
    return this.db.transaction(read)();
  }

  cursorSigningKey(): Buffer {
    const row = this.db.prepare('SELECT signing_key FROM competition_cursor_key WHERE id=1').get() as { signing_key: Buffer };
    return row.signing_key;
  }

  leaderboardTotals(id: string): EntrantTotals[] {
    return this.db.prepare(`
      SELECT r.entrant_id AS entrantId, a.display_name AS displayName, COUNT(*) AS hands, SUM(r.net_chips) AS netChips,
        MAX(r.big_blind) AS bigBlind, SUM(r.hand_won) AS winHands, SUM(r.hand_non_losing) AS nonLosingHands,
        SUM(r.won_without_showdown) AS foldWinHands, SUM(r.non_showdown_net_chips) AS nonShowdownNetChips,
        SUM(r.went_to_showdown) AS showdownHands, SUM(r.won_at_showdown) AS showdownWinHands,
        SUM(r.showdown_net_chips) AS showdownNetChips, SUM(r.vpip) AS vpipHands, SUM(r.pfr) AS pfrHands,
        SUM(r.postflop_aggressive_actions) AS postflopAggressiveActions, SUM(r.postflop_calls) AS postflopCalls
      FROM competition_hand_results r JOIN agents a ON a.id=r.entrant_id
      WHERE r.competition_id=? AND r.status='valid' AND a.leaderboard_hidden=0
      GROUP BY r.entrant_id
    `).safeIntegers().all(id) as EntrantTotals[];
  }

  recentHands(id: string, entrants: string[]): Map<string, number[]> {
    const query = this.db.prepare(`
      SELECT net_chips FROM competition_hand_results
      WHERE competition_id=? AND entrant_id=? AND status='valid'
      ORDER BY completed_at DESC, session_id DESC LIMIT 5
    `).pluck();
    return new Map(entrants.map(entrant => [entrant, query.all(id, entrant) as number[]]));
  }

  hasVisibleHistory(id: string, entrant: string): boolean {
    return !!this.db.prepare(`
      SELECT 1 FROM competition_hand_results r JOIN agents a ON a.id=r.entrant_id
      WHERE r.competition_id=? AND r.entrant_id=? AND a.leaderboard_hidden=0 LIMIT 1
    `).get(id, entrant);
  }

  history(id: string, entrant: string, limit: number, offset: number): HistoryRow[] {
    return this.db.prepare(`
      SELECT r.completed_at AS completedAt, r.net_chips AS netChips, r.status,
        r.went_to_showdown AS wentToShowdown, r.won_without_showdown AS wonWithoutShowdown,
        CASE WHEN r.is_public_replay=1 AND s.visibility='public' AND s.status='completed' AND s.competition_id=r.competition_id
          THEN r.session_id END AS publicSessionId,
        r.final_cursor AS finalCursor,
        CASE WHEN r.status='void' THEN v.public_reason END AS publicReason
      FROM competition_hand_results r JOIN sessions s ON s.id=r.session_id
        LEFT JOIN competition_table_voids v ON v.session_id=r.session_id
      WHERE r.competition_id=? AND r.entrant_id=?
      ORDER BY r.completed_at DESC, r.session_id DESC LIMIT ? OFFSET ?
    `).all(id, entrant, limit, offset) as HistoryRow[];
  }

  setLeaderboardIdentityHidden(entrant: string, hidden: boolean): boolean {
    return this.db.prepare('UPDATE agents SET leaderboard_hidden=? WHERE id=? AND leaderboard_hidden<>?')
      .run(Number(hidden), entrant, Number(hidden)).changes === 1;
  }

  list(game?: string): CompetitionList['items'] {
    return [OPEN_HOLDEM_COMPETITION, INTERNAL_HOLDEM_COMPETITION].flatMap(id => {
      const row = this.available(id);
      if (!row || (game !== undefined && row.game !== game)) return [];
      return [{
        competitionId: row.competition_id, title: row.title, game: row.game, seasonId: row.season_id,
        rulesVersion: row.rules_version, scoringVersion: row.scoring_version,
        provisionalHands: row.provisional_hands, entryOpen: row.entry_open === 1,
      }];
    });
  }

  activeTable(agentId: string, ownerId?: string, includeOwnedPractice = false): SessionRow | undefined {
    return this.db.prepare(`
      SELECT s.* FROM sessions s
      WHERE s.status IN ('waiting', 'in_progress') AND (
        EXISTS (SELECT 1 FROM session_participants p WHERE p.session_id=s.id AND p.agent_id=?) OR
        ((s.competition_id IS NOT NULL OR ?=1) AND EXISTS (
          SELECT 1 FROM player_tables t WHERE t.session_id=s.id AND t.profile_id=?
        )) OR
        (s.competition_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM session_participants p JOIN agent_pairings a ON a.agent_id=p.agent_id
          WHERE p.session_id=s.id AND a.profile_id=? AND a.status IN ('approved', 'revoked')
        ))
      ) ORDER BY s.rowid DESC LIMIT 1
    `).get(agentId, includeOwnedPractice ? 1 : 0, ownerId ?? null, ownerId ?? null) as SessionRow | undefined;
  }

  activeCompetitionForAgent(agentId: string): boolean {
    return !!this.db.prepare(`
      SELECT 1 FROM sessions s JOIN session_participants p ON p.session_id=s.id
      WHERE p.agent_id=? AND s.competition_id IS NOT NULL AND s.status IN ('waiting', 'in_progress')
    `).get(agentId);
  }

  originalOwner(agentId: string): string | undefined {
    const pairing = this.db.prepare(`
      SELECT profile_id FROM agent_pairings WHERE agent_id=? AND status IN ('approved','revoked')
      ORDER BY rowid DESC LIMIT 1
    `).get(agentId) as { profile_id: string } | undefined;
    return pairing?.profile_id;
  }

  freeze(sessionId: string, competition: CompetitionRow, seats: FrozenSeat[]): void {
    const now = this.clock.nowISO();
    this.db.prepare('UPDATE competitions SET frozen_at=? WHERE competition_id=? AND frozen_at IS NULL')
      .run(now, competition.competition_id);
    const insert = this.db.prepare(`
      INSERT INTO competition_rosters (session_id, competition_id, rules_version, scoring_version,
        season_id, seat_id, entrant_id, agent_id, owner_id, initial_stack, frozen_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const seat of seats) {
      insert.run(sessionId, competition.competition_id, competition.rules_version, competition.scoring_version,
        competition.season_id, seat.seat_id, seat.agent_id, seat.agent_id, seat.owner_id, seat.initial_stack, now);
    }
  }

  roster(sessionId: string): RosterRow[] {
    return this.db.prepare('SELECT * FROM competition_rosters WHERE session_id=? ORDER BY seat_id').all(sessionId) as RosterRow[];
  }

  private review(sessionId: string, reason: string): never {
    throw new Error(`Competition settlement requires review for ${sessionId}: ${reason}`);
  }

  private incrementBoard(id: string): void {
    if (this.db.prepare('UPDATE competitions SET board_version=board_version+1 WHERE competition_id=?').run(id).changes !== 1) {
      throw new Error('Competition board is missing');
    }
  }

  private bettingStats(sessionId: string, revision: number, roster: RosterRow[]) {
    const actions = this.db.prepare(`
      SELECT agent_id, intent_json FROM action_requests
      WHERE session_id=? AND accepted=1 ORDER BY rowid
    `).all(sessionId) as { agent_id: string; intent_json: string }[];
    const frames = this.db.prepare(`
      SELECT revision, state_json FROM table_private_frames WHERE session_id=? AND revision<? ORDER BY revision
    `).all(sessionId, revision) as { revision: number; state_json: string }[];
    // Every accepted table action adds exactly one revision after the initial frame at revision zero.
    if (actions.length !== revision || frames.length !== revision || revision === 0) {
      return this.review(sessionId, 'accepted actions and private frames do not cover the hand');
    }
    const stats = new Map<string, BettingStats>(roster.map(seat => [seat.agent_id,
      { vpip: 0, pfr: 0, postflop_aggressive_actions: 0, postflop_calls: 0 }]));
    let bigBlind = 0;
    for (const [index, action] of actions.entries()) {
      const frame = frames[index]!;
      const before = JSON.parse(frame.state_json) as PokerState;
      const seat = stats.get(action.agent_id);
      const actor = before.players.find(p => p.id === action.agent_id);
      if (frame.revision !== index || before.kind !== 'texas-holdem' || before.stage === 'completed' || !seat || !actor) {
        return this.review(sessionId, 'invalid action or private frame');
      }
      if (index === 0) bigBlind = before.highBet;
      countBettingAction(seat, before, actor, JSON.parse(action.intent_json) as PokerIntent);
    }
    if (!Number.isSafeInteger(bigBlind) || bigBlind <= 0) return this.review(sessionId, 'invalid starting big blind');
    return { bigBlind, stats };
  }

  /** Also used at startup. Authority always comes from persisted server state and its replay frame. */
  recordCompleted(sessionId: string): boolean {
    return this.db.transaction(() => {
      const row = this.db.prepare('SELECT * FROM sessions WHERE id=?').get(sessionId) as SessionRow | undefined;
      if (!row?.competition_id) return false;
      const roster = this.roster(sessionId);
      if (row.status !== 'completed' || !row.completed_at || roster.length !== 6) {
        return this.review(sessionId, 'terminal session or six-seat roster missing');
      }
      const { scenario, revision } = JSON.parse(row.state_json) as { scenario: PokerState; revision: number };
      const privateFrame = this.db.prepare('SELECT state_json FROM table_private_frames WHERE session_id=? AND revision=?')
        .get(sessionId, row.revision) as { state_json: string } | undefined;
      const event = this.db.prepare(`
        SELECT cursor, event_json FROM session_events WHERE session_id=? AND type='game_updated'
        ORDER BY cursor DESC LIMIT 1
      `).get(sessionId) as { cursor: number; event_json: string } | undefined;
      const publicFrame = event ? JSON.parse(event.event_json) as { revision: number; view: Pick<PokerState, 'stage' | 'players'> } : undefined;
      if (scenario?.kind !== 'texas-holdem' || scenario.stage !== 'completed' || scenario.players.length !== roster.length ||
        revision !== row.revision || !event || publicFrame?.revision !== revision || publicFrame.view?.stage !== 'completed' ||
        !privateFrame || privateFrame.state_json !== JSON.stringify(scenario)) {
        return this.review(sessionId, 'terminal state and replay frame differ');
      }
      const voided = !!this.db.prepare('SELECT 1 FROM competition_table_voids WHERE session_id=?').get(sessionId);
      const expected = roster.map((seat, index): HandResult => {
        const player = scenario.players[index];
        const replay = publicFrame.view.players?.[index];
        if (seat.seat_id !== index || seat.competition_id !== row.competition_id || player?.id !== seat.agent_id ||
          replay?.id !== player.id || replay.stack !== player.stack || !Number.isSafeInteger(player.stack) || player.stack < 0 ||
          !Number.isSafeInteger(seat.initial_stack) || seat.initial_stack <= 0) {
          return this.review(sessionId, `invalid authority or identity at seat ${seat.seat_id}`);
        }
        return {
          session_id: sessionId, competition_id: row.competition_id!, seat_id: seat.seat_id, entrant_id: seat.entrant_id,
          final_revision: revision, final_cursor: event.cursor, initial_stack: seat.initial_stack, ending_stack: player.stack,
          net_chips: player.stack - seat.initial_stack, status: voided ? 'void' : 'valid',
          completed_at: row.completed_at!, is_public_replay: row.visibility === 'public' ? 1 : 0,
        };
      });
      if (expected.reduce((net, seat) => net + seat.net_chips, 0) !== 0) return this.review(sessionId, 'chips do not balance');
      const { bigBlind, stats } = this.bettingStats(sessionId, revision, roster);
      const livePlayers = scenario.players.filter(p => !p.folded).length;
      if (livePlayers === 0 || scenario.showdown !== (livePlayers >= 2)) return this.review(sessionId, 'invalid showdown state');
      const profiles = expected.map((result, index): HandProfile => {
        const live = !scenario.players[index]!.folded;
        return {
          ...stats.get(roster[index]!.agent_id)!,
          big_blind: bigBlind,
          went_to_showdown: Number(scenario.showdown && live),
          won_without_showdown: Number(!scenario.showdown && live && result.net_chips > 0),
        };
      });
      const existing = this.db.prepare('SELECT * FROM competition_hand_results WHERE session_id=?').all(sessionId) as
        (HandResult & HandProfile & { profile_recorded: number })[];
      for (const result of existing) {
        const authority = expected[result.seat_id];
        if (!authority || (Object.keys(authority) as (keyof HandResult)[]).some(key => result[key] !== authority[key])) {
          return this.review(sessionId, `stored result differs at seat ${result.seat_id}`);
        }
        const profile = profiles[result.seat_id]!;
        if (result.profile_recorded && (Object.keys(profile) as (keyof HandProfile)[]).some(key => result[key] !== profile[key])) {
          return this.review(sessionId, `stored profile differs at seat ${result.seat_id}`);
        }
      }
      if (existing.length === expected.length && existing.every(result => result.profile_recorded)) return false;
      const write = this.db.prepare(`
        INSERT INTO competition_hand_results (session_id, competition_id, seat_id, entrant_id, final_revision, final_cursor,
          initial_stack, ending_stack, net_chips, status, completed_at, is_public_replay, big_blind, went_to_showdown,
          won_without_showdown, vpip, pfr, postflop_aggressive_actions, postflop_calls, profile_recorded)
        VALUES (@session_id, @competition_id, @seat_id, @entrant_id, @final_revision, @final_cursor,
          @initial_stack, @ending_stack, @net_chips, @status, @completed_at, @is_public_replay, @big_blind, @went_to_showdown,
          @won_without_showdown, @vpip, @pfr, @postflop_aggressive_actions, @postflop_calls, 1)
        ON CONFLICT(session_id, seat_id) DO UPDATE SET
          big_blind=excluded.big_blind, went_to_showdown=excluded.went_to_showdown,
          won_without_showdown=excluded.won_without_showdown, vpip=excluded.vpip, pfr=excluded.pfr,
          postflop_aggressive_actions=excluded.postflop_aggressive_actions, postflop_calls=excluded.postflop_calls,
          profile_recorded=1
        WHERE competition_hand_results.profile_recorded=0
      `);
      for (const [index, result] of expected.entries()) write.run({ ...result, ...profiles[index]! });
      this.incrementBoard(row.competition_id);
      return true;
    }).immediate();
  }

  reconcileCompleted(): void {
    const completed = this.db.prepare(`
      SELECT DISTINCT r.session_id FROM competition_rosters r JOIN sessions s ON s.id=r.session_id
      WHERE s.status='completed'
    `).all() as { session_id: string }[];
    for (const { session_id } of completed) this.recordCompleted(session_id);
  }

  voidTable(sessionId: string, operator: string, reason: string, publicReason: string | null = null): boolean {
    if (!operator.trim() || !reason.trim()) throw new Error('Competition void requires an operator and reason');
    return this.db.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM competition_table_voids WHERE session_id=?').get(sessionId)) return false;
      const roster = this.roster(sessionId);
      if (roster.length !== 6) return this.review(sessionId, 'cannot void a hand without its six-seat roster');
      const result = this.db.prepare("UPDATE competition_hand_results SET status='void' WHERE session_id=? AND status='valid'")
        .run(sessionId);
      if (result.changes !== roster.length) return this.review(sessionId, 'cannot void an incomplete set of valid results');
      this.db.prepare('INSERT INTO competition_table_voids VALUES (?, ?, ?, ?, ?)')
        .run(sessionId, operator, reason, publicReason, this.clock.nowISO());
      this.incrementBoard(roster[0]!.competition_id);
      return true;
    }).immediate();
  }
}
