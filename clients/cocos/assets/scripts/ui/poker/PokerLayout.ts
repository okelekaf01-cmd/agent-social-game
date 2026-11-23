export interface Box { x: number; y: number; w: number; h: number }
export interface PokerLayout {
  compact: boolean; roster: Box; seats: Box[]; cards: Box[];
  center: Box; feed: Box; shouts: Box; privateHand: Box;
  progressY: number; stageY: number; pot: { x: number; y: number }; actorY: number;
}
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
/** Positions in board-root coordinates. Header and replay controls live outside this box. */
export function pokerLayout(width: number, height: number, playerCount = 6, hasOwner = true): PokerLayout {
  const compact = width < 840, pad = compact ? 18 : 32, gap = compact ? 12 : 28;
  const w = width - pad * 2, top = height / 2 - 10, bottom = -height / 2 + 10;
  const seatH = compact ? 128 : 118, utilityH = compact ? 150 : 152;
  const centerH = height - 20 - seatH * 2 - utilityH - 30;
  const seatW = Math.min(240, (w - gap * 2) / 3), stride = Math.min((w - seatW) / 2, 420);
  const seats: Box[] = Array.from({length: playerCount}, (_, i) => ({
    x: (i % 3 - 1) * stride, y: i < 3 ? top - seatH / 2 : top - seatH - centerH - seatH / 2,
    w: seatW, h: seatH,
  }));
  const center = { x: 0, y: top - seatH - centerH / 2, w: Math.min(w, 760), h: centerH };
  const cardH = Math.min(compact ? 190 : 145, Math.max(64, centerH - 140)), cardW = Math.min(cardH * .69, (w - 80) / 5);
  const stageY = center.y + (cardH + 140) / 2 - 22, progressY = stageY + 22;
  const cy = stageY - 28 - cardH / 2;
  const cards = Array.from({length: 5}, (_,i) => ({ x: (i-2)*(cardW+12), y: cy, w: cardW, h: cardH }));
  const pot = { x: 0, y: cy - cardH / 2 - 25 }, actorY = pot.y - 32;
  const ownW = hasOwner ? (compact ? w * .44 : Math.min(330, w * .34)) : 0;
  const shouts = { x: hasOwner ? -(ownW + gap)/2 : 0, y: bottom + utilityH/2, w: w - ownW - (hasOwner ? gap : 0), h: utilityH };
  const privateHand = { x: w/2-ownW/2, y: bottom+utilityH/2, w: ownW, h: utilityH };
  return { compact, roster: {x:0,y:0,w,h:height}, seats, cards, center, feed: {x:0,y:0,w:0,h:0}, shouts, privateHand, progressY, stageY, pot, actorY };
}

export function seatSpeechBox(seat: Box, width: number, compact: boolean): Box {
  const w = Math.min(compact ? 218 : 280, width - 36);
  const edge = (width - w) / 2 - 18;
  const direction = seat.y >= 0 ? -1 : 1;
  return { x: clamp(seat.x, -edge, edge), y: seat.y + direction * (seat.h / 2 + 4), w, h: 42 };
}

/** Weighted by glyph width, keeping CJK and long uploaded names within fixed UI boxes. */
export function clipped(value: string, width: number, fontSize: number, lines = 1): string {
  const limit = Math.max(1, width / fontSize * lines - .9);
  let units = 0, result = '';
  for (const glyph of Array.from(value.replace(/\s+/g, ' ').trim())) {
    const next = /[\u0000-\u00ff]/.test(glyph) ? .58 : 1;
    if (units + next > limit) return result.trimEnd() + '…';
    result += glyph; units += next;
  }
  return result;
}
