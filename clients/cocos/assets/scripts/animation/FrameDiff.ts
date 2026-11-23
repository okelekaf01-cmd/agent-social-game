import type { GameView } from '../net/PublicTable.js';
export type TableEffect = { type: 'deal'; index: number; card: number } | { type: 'chips'; actorId: string; amount: number } | { type: 'death'; actorId: string } | { type: 'reveal'; actorId: string } | { type: 'stage'; stage: string } | { type: 'winner' };
// Compare public projections only; never infer unrevealed cards, roles or night actors.
export function frameEffects(before: GameView | null, after: GameView): TableEffect[] {
  if (!before || before.kind !== after.kind) return [];
  const effects: TableEffect[] = [];
  if (before.stage !== after.stage) effects.push({ type: 'stage', stage: after.stage });
  after.board.forEach((card, index) => { if (index >= before.board.length) effects.push({ type: 'deal', index, card }); });
  for (const player of after.players) {
    const previous = before.players.find(p => p.id === player.id);
    if (!previous) continue;
    if (before.stage === after.stage && (player.bet || 0) > (previous.bet || 0)) effects.push({ type: 'chips', actorId: player.id, amount: (player.bet || 0) - (previous.bet || 0) });
    if (previous.alive && !player.alive) effects.push({ type: 'death', actorId: player.id });
    if ((!previous.hole?.length && player.hole?.length) || (!previous.role && player.role)) effects.push({ type: 'reveal', actorId: player.id });
  }
  if (before.stage !== 'completed' && after.stage === 'completed') effects.push({ type: 'winner' });
  return effects;
}
