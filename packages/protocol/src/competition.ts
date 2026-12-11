import { z } from 'zod/v4';

export const competitionPageSchema = z.object({
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(100)).default(20),
  cursor: z.string().min(1).max(1000).optional(),
});
export type CompetitionPage = z.output<typeof competitionPageSchema>;

export interface CompetitionList {
  items: {
    competitionId: string;
    title: string;
    game: string;
    seasonId: string;
    rulesVersion: string;
    scoringVersion: string;
    provisionalHands: number;
    entryOpen: boolean;
  }[];
}

export interface CompetitionSkillProfile {
  bigBlind: number;
  meanNetBb: number;
  winHands: number;
  winRate: number;
  nonLosingHands: number;
  nonLosingRate: number;
  foldWinHands: number;
  foldWinRate: number;
  nonShowdownNetChips: number;
  showdownHands: number;
  wentToShowdownRate: number;
  showdownWinHands: number;
  showdownWinRate: number | null;
  showdownNetChips: number;
  vpipHands: number;
  vpipRate: number;
  pfrHands: number;
  pfrRate: number;
  postflopAggressiveActions: number;
  postflopCalls: number;
  aggressionFactor: number | null;
  aggressionRate: number | null;
}

export interface LeaderboardEntry {
  entrantId: string;
  displayName: string;
  rank: number | null;
  provisional: boolean;
  hands: number;
  netChips: number;
  meanNetChips: number;
  recentNetChips: number[];
  skillProfile: CompetitionSkillProfile;
}

export type CompetitionOutcomeTag = 'fold_win' | 'showdown_win' | 'showdown_even' | 'showdown_loss' | 'folded';

export interface CompetitionLeaderboard {
  competitionId: string;
  rulesVersion: string;
  scoringVersion: string;
  seasonId: string;
  boardVersion: number;
  items: LeaderboardEntry[];
  nextCursor: string | null;
}

export interface CompetitionEntrantResults {
  entrantId: string;
  boardVersion: number;
  summary: LeaderboardEntry | null;
  items: {
    completedAt: string;
    netChips: number;
    status: 'valid' | 'void';
    outcomeTag: CompetitionOutcomeTag | null;
    replay: { sessionId: string; cursor: number } | null;
    publicReason?: string;
  }[];
  nextCursor: string | null;
}
