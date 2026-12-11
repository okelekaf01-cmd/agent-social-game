import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SessionRepo } from '@fieldtrip/infrastructure';
import {
  competitionPageSchema, ErrorCode, type CompetitionEntrantResults, type CompetitionLeaderboard,
  type CompetitionOutcomeTag, type CompetitionSkillProfile, type LeaderboardEntry,
} from '@fieldtrip/protocol';
import { AppError } from './app-error.js';

type Scope = { competitionId: string; entrantId: string | null; limit: number };
type Position = Scope & { boardVersion: number; offset: number };
type Total = ReturnType<SessionRepo['competitions']['leaderboardTotals']>[number];
type Ranked = Total & { rank: number | null; provisional: boolean };

function requireReadable(repo: SessionRepo, id: string) {
  const competition = repo.competitions.readable(id);
  if (!competition || competition.game !== 'texas-holdem' || !['test-net-v1', 'ev-profile-v1'].includes(competition.scoring_version)) {
    throw new AppError(ErrorCode.SESSION_NOT_FOUND, 'Competition not found.', 404);
  }
  return competition;
}

function compareMean(a: Total, b: Total): number {
  const difference = a.netChips * b.hands - b.netChips * a.hands;
  return difference > 0n ? -1 : difference < 0n ? 1 : 0;
}

function roundedRatio(numerator: bigint, denominator: bigint, scale: bigint): number {
  const magnitude = numerator < 0n ? -numerator : numerator;
  const rounded = (magnitude * scale + denominator / 2n) / denominator;
  if (rounded === 0n) return 0;
  const display = Number(rounded / scale) + Number(rounded % scale) / Number(scale);
  return numerator < 0n ? -display : display;
}

function skillProfile(row: Total): CompetitionSkillProfile {
  const handsRate = (count: bigint) => roundedRatio(count, row.hands, 10_000n);
  const postflopActions = row.postflopAggressiveActions + row.postflopCalls;
  return {
    bigBlind: Number(row.bigBlind),
    meanNetBb: roundedRatio(row.netChips, row.hands * row.bigBlind, 100n),
    winHands: Number(row.winHands),
    winRate: handsRate(row.winHands),
    nonLosingHands: Number(row.nonLosingHands),
    nonLosingRate: handsRate(row.nonLosingHands),
    foldWinHands: Number(row.foldWinHands),
    foldWinRate: handsRate(row.foldWinHands),
    nonShowdownNetChips: Number(row.nonShowdownNetChips),
    showdownHands: Number(row.showdownHands),
    wentToShowdownRate: handsRate(row.showdownHands),
    showdownWinHands: Number(row.showdownWinHands),
    showdownWinRate: row.showdownHands === 0n ? null : roundedRatio(row.showdownWinHands, row.showdownHands, 10_000n),
    showdownNetChips: Number(row.showdownNetChips),
    vpipHands: Number(row.vpipHands),
    vpipRate: handsRate(row.vpipHands),
    pfrHands: Number(row.pfrHands),
    pfrRate: handsRate(row.pfrHands),
    postflopAggressiveActions: Number(row.postflopAggressiveActions),
    postflopCalls: Number(row.postflopCalls),
    aggressionFactor: row.postflopCalls === 0n ? null : roundedRatio(row.postflopAggressiveActions, row.postflopCalls, 100n),
    aggressionRate: postflopActions === 0n ? null : roundedRatio(row.postflopAggressiveActions, postflopActions, 10_000n),
  };
}

function rankEntrants(repo: SessionRepo, id: string, provisionalHands: number): Ranked[] {
  const threshold = BigInt(provisionalHands);
  const ranked = repo.competitions.leaderboardTotals(id).map(row => ({ ...row, provisional: row.hands < threshold }));
  ranked.sort((a, b) => Number(a.provisional) - Number(b.provisional) || compareMean(a, b) ||
    (a.entrantId < b.entrantId ? -1 : a.entrantId > b.entrantId ? 1 : 0));
  let previousRank = 0;
  return ranked.map((entrant, index) => {
    if (entrant.provisional) return { ...entrant, rank: null };
    const previous = ranked[index - 1];
    if (!previous || compareMean(entrant, previous) !== 0) previousRank = index + 1;
    return { ...entrant, rank: previousRank };
  });
}

function serializeEntry(row: Ranked, recentNetChips: number[]): LeaderboardEntry {
  return {
    entrantId: row.entrantId, displayName: row.displayName, rank: row.rank, provisional: row.provisional,
    hands: Number(row.hands), netChips: Number(row.netChips), meanNetChips: roundedRatio(row.netChips, row.hands, 1_000_000n),
    recentNetChips, skillProfile: skillProfile(row),
  };
}

function outcomeTag(row: ReturnType<SessionRepo['competitions']['history']>[number]): CompetitionOutcomeTag | null {
  if (row.status === 'void') return null;
  if (row.wonWithoutShowdown) return 'fold_win';
  if (!row.wentToShowdown) return 'folded';
  if (row.netChips === 0) return 'showdown_even';
  return row.netChips > 0 ? 'showdown_win' : 'showdown_loss';
}

function signature(payload: string, key: Buffer): Buffer {
  return createHmac('sha256', key).update(payload).digest();
}

function encodeCursor(scope: Scope, boardVersion: number, offset: number, key: Buffer): string {
  const position: Position = { ...scope, boardVersion, offset };
  const payload = Buffer.from(JSON.stringify(position)).toString('base64url');
  return payload + '.' + signature(payload, key).toString('base64url');
}

function decodeOffset(cursor: string, scope: Scope, boardVersion: number, key: Buffer): number {
  const invalid = () => new AppError(ErrorCode.INVALID_REQUEST, 'Invalid competition page cursor.', 400);
  const match = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(cursor);
  if (!match) throw invalid();
  const [_, payload, signed] = match;
  const supplied = Buffer.from(signed!, 'base64url');
  const expected = signature(payload!, key);
  if (supplied.toString('base64url') !== signed || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw invalid();
  }
  const position = JSON.parse(Buffer.from(payload!, 'base64url').toString('utf8')) as Position;
  if (position.competitionId !== scope.competitionId || position.entrantId !== scope.entrantId || position.limit !== scope.limit ||
    !Number.isSafeInteger(position.boardVersion) || position.boardVersion < 0 ||
    !Number.isSafeInteger(position.offset) || position.offset < scope.limit || position.offset % scope.limit !== 0) {
    throw invalid();
  }
  if (position.boardVersion !== boardVersion) {
    throw new AppError(ErrorCode.LEADERBOARD_CHANGED, 'The leaderboard changed. Reload the first page.', 409);
  }
  return position.offset;
}

export function competitionLeaderboard(repo: SessionRepo, id: string, query: unknown): CompetitionLeaderboard {
  return repo.competitions.readSnapshot(() => {
    const current = requireReadable(repo, id);
    const page = competitionPageSchema.parse(query);
    const scope = { competitionId: id, entrantId: null, limit: page.limit };
    const key = repo.competitions.cursorSigningKey();
    const offset = page.cursor ? decodeOffset(page.cursor, scope, current.board_version, key) : 0;
    const withRanks = rankEntrants(repo, id, current.provisional_hands);
    const selected = withRanks.slice(offset, offset + page.limit);
    const recent = repo.competitions.recentHands(id, selected.map(entrant => entrant.entrantId));
    return {
      competitionId: id, rulesVersion: current.rules_version, scoringVersion: current.scoring_version, seasonId: current.season_id,
      boardVersion: current.board_version,
      items: selected.map(row => serializeEntry(row, recent.get(row.entrantId)!)),
      nextCursor: offset + page.limit < withRanks.length ? encodeCursor(scope, current.board_version, offset + page.limit, key) : null,
    };
  });
}

export function competitionEntrantResults(repo: SessionRepo, id: string, entrantId: string, query: unknown): CompetitionEntrantResults {
  return repo.competitions.readSnapshot(() => {
    const current = requireReadable(repo, id);
    const page = competitionPageSchema.parse(query);
    const scope = { competitionId: id, entrantId, limit: page.limit };
    const key = repo.competitions.cursorSigningKey();
    const offset = page.cursor ? decodeOffset(page.cursor, scope, current.board_version, key) : 0;
    if (!repo.competitions.hasVisibleHistory(id, entrantId)) {
      throw new AppError(ErrorCode.AGENT_NOT_FOUND, 'Competition entrant not found.', 404);
    }
    const rows = repo.competitions.history(id, entrantId, page.limit + 1, offset);
    const ranked = rankEntrants(repo, id, current.provisional_hands).find(entry => entry.entrantId === entrantId);
    return {
      entrantId, boardVersion: current.board_version,
      summary: ranked ? serializeEntry(ranked, repo.competitions.recentHands(id, [entrantId]).get(entrantId)!) : null,
      items: rows.slice(0, page.limit).map(row => ({
        completedAt: row.completedAt, netChips: row.netChips, status: row.status, outcomeTag: outcomeTag(row),
        replay: row.publicSessionId ? { sessionId: row.publicSessionId, cursor: row.finalCursor } : null,
        ...(row.publicReason ? { publicReason: row.publicReason } : {}),
      })),
      nextCursor: rows.length > page.limit ? encodeCursor(scope, current.board_version, offset + page.limit, key) : null,
    };
  });
}
