import { SeededRandom } from "../../../game-kernel/src/index.js";
import { RuleError, type GameFeed, type GameObservation, type GameView, type PokerIntent, type PokerPlayer, type PokerState, type RosterPlayer } from "./types.js";

export const HAND_NAMES = ["高牌", "一对", "两对", "三条", "顺子", "同花", "葫芦", "四条", "同花顺"];
export const HOLDEM_BIG_BLIND = 20;
const SMALL_BLIND = HOLDEM_BIG_BLIND / 2;
export const rankOf = (card: number) => card % 13 + 2;
export function compareHands(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const difference = (a[i] ?? 0) - (b[i] ?? 0); if (difference) return difference; }
  return 0;
}
function five(cards: number[]): number[] {
  const ranks = cards.map(rankOf).sort((a, b) => b - a);
  const groups = [...new Set(ranks)].map((r) => ({ r, n: ranks.filter((v) => v === r).length })).sort((a, b) => b.n - a.n || b.r - a.r);
  const unique = [...new Set(ranks)];
  const straight = unique.length === 5 && unique[0]! - unique[4]! === 4 ? unique[0]! : unique.join(",") === "14,5,4,3,2" ? 5 : 0;
  const flush = cards.every((c) => Math.floor(c / 13) === Math.floor(cards[0]! / 13));
  const g = groups[0]!;
  if (flush && straight) return [8, straight];
  if (g.n === 4) return [7, g.r, groups[1]!.r];
  if (g.n === 3 && groups[1]!.n === 2) return [6, g.r, groups[1]!.r];
  if (flush) return [5, ...ranks];
  if (straight) return [4, straight];
  if (g.n === 3) return [3, ...groups.map((v) => v.r)];
  if (g.n === 2 && groups[1]!.n === 2) return [2, ...groups.map((v) => v.r)];
  if (g.n === 2) return [1, ...groups.map((v) => v.r)];
  return [0, ...ranks];
}
export function bestHand(cards: number[]): number[] {
  if (cards.length < 5 || cards.length > 7 || new Set(cards).size !== cards.length) throw new RuleError("需要 5–7 张不重复的牌。");
  let best: number[] = [];
  for (let a = 0; a < cards.length - 4; a++) for (let b = a + 1; b < cards.length - 3; b++)
    for (let c = b + 1; c < cards.length - 2; c++) for (let d = c + 1; d < cards.length - 1; d++) for (let e = d + 1; e < cards.length; e++) {
      const value = five([cards[a]!, cards[b]!, cards[c]!, cards[d]!, cards[e]!]);
      if (compareHands(value, best) > 0) best = value;
    }
  return best;
}
export function createPoker(roster: RosterPlayer[], seed: number): PokerState {
  if (roster.length < 2 || roster.length > 6 || new Set(roster.map((p) => p.id)).size !== roster.length) throw new RuleError("德州需要 2–6 位不同玩家。");
  const deck = new SeededRandom(seed).shuffle(Array.from({ length: 52 }, (_, i) => i));
  const players: PokerPlayer[] = roster.map((p) => ({ ...p, hole: [deck.pop()!, deck.pop()!], stack: 1000, bet: 0, contributed: 0, folded: false, actedAtBet: null, action: "等待行动" }));
  const dealer = (seed >>> 0) % players.length;
  const small = players.length === 2 ? dealer : (dealer + 1) % players.length;
  const big = (small + 1) % players.length;
  for (const [index, chips] of [[small, SMALL_BLIND], [big, HOLDEM_BIG_BLIND]]) {
    const player = players[index!]!; player.stack -= chips!; player.bet = chips!; player.contributed = chips!; player.action = chips === SMALL_BLIND ? `小盲 ${chips}` : `大盲 ${chips}`;
  }
  return { kind: "texas-holdem", seed, players, deck, board: [], dealer, stage: "preflop", actorIndex: (big + 1) % players.length,
    pending: players.map((p) => p.id), highBet: HOLDEM_BIG_BLIND, minRaise: HOLDEM_BIG_BLIND, pots: [], showdown: false };
}
export function canRaise(s: PokerState, p: PokerPlayer): boolean {
  return p.stack + p.bet > s.highBet && (p.actedAtBet === null || s.highBet - p.actedAtBet >= s.minRaise);
}
export function settlePoker(s: PokerState, showdown: boolean): void {
  s.showdown = showdown;
  const live = s.players.filter((p) => !p.folded);
  if (live.length === 1) {
    const amount = s.players.reduce((sum, p) => sum + p.contributed, 0);
    live[0]!.stack += amount; s.pots = [{ amount, winnerIds: [live[0]!.id] }];
  } else {
    let previous = 0;
    for (const level of [...new Set(s.players.map((p) => p.contributed).filter(Boolean))].sort((a, b) => a - b)) {
      const contributors = s.players.filter((p) => p.contributed >= level);
      const amount = (level - previous) * contributors.length; previous = level;
      // A sole contributor receives the uncalled portion back; it is not a contested pot.
      if (contributors.length === 1) { contributors[0]!.stack += amount; continue; }
      const eligible = contributors.filter((p) => !p.folded);
      if (!eligible.length) throw new RuleError("底池没有合法获胜者。");
      let winners: PokerPlayer[] = []; let best: number[] = [];
      for (const player of eligible) {
        const hand = bestHand([...s.board, ...player.hole]); const comparison = compareHands(hand, best);
        if (comparison > 0) { best = hand; winners = [player]; } else if (comparison === 0) winners.push(player);
      }
      winners.sort((a, b) => ((s.players.indexOf(a) - s.dealer - 1 + s.players.length) % s.players.length) - ((s.players.indexOf(b) - s.dealer - 1 + s.players.length) % s.players.length));
      const share = Math.floor(amount / winners.length); const remainder = amount % winners.length;
      winners.forEach((p, i) => { p.stack += share + (i < remainder ? 1 : 0); });
      s.pots.push({ amount, winnerIds: winners.map((p) => p.id) });
    }
  }
  s.stage = "completed"; s.pending = []; s.actorIndex = -1;
}
function nextStreet(s: PokerState, feed: GameFeed[]): void {
  if (s.stage === "river") { settlePoker(s, true); feed.push({ type: "system", street: "river", text: "摊牌 · 底池已按最佳五张牌结算。" }); return; }
  s.deck.pop(); // burn one card
  const count = s.stage === "preflop" ? 3 : 1;
  for (let i = 0; i < count; i++) s.board.push(s.deck.pop()!);
  s.stage = s.stage === "preflop" ? "flop" : s.stage === "flop" ? "turn" : "river";
  s.highBet = 0; s.minRaise = HOLDEM_BIG_BLIND;
  s.players.forEach((p) => { p.bet = 0; p.actedAtBet = null; if (!p.folded) p.action = p.stack ? "等待行动" : "全下"; });
  s.pending = s.players.filter((p) => !p.folded && p.stack > 0).map((p) => p.id);
  feed.push({ type: "system", street: s.stage, text: `发出${{ flop: "翻牌", turn: "转牌", river: "河牌" }[s.stage]}。` });
  if (s.pending.length <= 1) { s.pending = []; nextStreet(s, feed); return; }
  for (let offset = 1; offset <= s.players.length; offset++) {
    const index = (s.dealer + offset) % s.players.length;
    if (s.pending.includes(s.players[index]!.id)) { s.actorIndex = index; break; }
  }
}
export function actPoker(state: PokerState, actorId: string, intent: PokerIntent): { state: PokerState; feed: GameFeed[] } {
  const s = structuredClone(state); const p = s.players[s.actorIndex];
  if (s.stage === "completed" || !p || p.id !== actorId) throw new RuleError("尚未轮到这位玩家行动。");
  const street = s.stage, previousBet = p.bet;
  const cost = s.highBet - previousBet; let text = "";
  switch (intent.type) {
    case "fold": p.folded = true; text = "弃牌"; break;
    case "check": if (cost > 0) throw new RuleError("面对下注不能过牌。"); text = "过牌"; break;
    case "call": { if (cost <= 0) throw new RuleError("没有需要跟注的筹码。"); const amount = Math.min(cost, p.stack); p.stack -= amount; p.bet += amount; p.contributed += amount; text = `跟注 ${amount}${p.stack === 0 ? " · 全下" : ""}`; break; }
    case "raise": case "all_in": {
      const amount = intent.type === "all_in" ? p.bet + p.stack : intent.amount;
      if (!Number.isSafeInteger(amount) || amount <= p.bet || amount > p.bet + p.stack) throw new RuleError("下注总额必须是筹码范围内的整数。");
      if (amount <= s.highBet) {
        if (intent.type !== "all_in") throw new RuleError("加注必须超过当前下注。");
      } else {
        if (!canRaise(s, p)) throw new RuleError("不足额全下尚未重新开放加注。");
        const increase = amount - s.highBet;
        if (increase < s.minRaise && amount !== p.bet + p.stack) throw new RuleError(`最小加注至 ${s.highBet + s.minRaise}。`);
        if (increase >= s.minRaise) s.minRaise = increase;
        s.highBet = amount;
      }
      const chips = amount - p.bet; p.stack -= chips; p.bet = amount; p.contributed += chips;
      text = p.stack === 0 ? `全下至 ${amount}` : `加注至 ${amount}`;
      s.pending = s.players.filter((q) => q.id !== p.id && !q.folded && q.stack > 0 && (q.actedAtBet === null || q.bet < s.highBet)).map((q) => q.id);
      break;
    }
    default: throw new RuleError("这不是合法的德州行动。");
  }
  p.action = text; p.actedAtBet = s.highBet; s.pending = s.pending.filter((id) => id !== p.id);
  const feed: GameFeed[] = [{ type: "action", actorId, street, text, pokerAction: {
    type: intent.type, chipsAdded: p.bet - previousBet, streetBet: p.bet,
  } }];
  if (s.players.filter((q) => !q.folded).length === 1) { settlePoker(s, false); feed.push({ type: "system", street, text: "其余玩家弃牌，底池直接归获胜者。" }); }
  else if (!s.pending.length) nextStreet(s, feed);
  else {
    for (let i = 1; i <= s.players.length; i++) { const index = (s.actorIndex + i) % s.players.length; if (s.pending.includes(s.players[index]!.id)) { s.actorIndex = index; break; } }
  }
  return { state: s, feed };
}
export function pokerView(s: PokerState): GameView {
  return { kind: s.kind, stage: s.stage, actorId: s.players[s.actorIndex]?.id ?? null, board: s.board,
    pot: s.stage === "completed" ? 0 : s.players.reduce((n, p) => n + p.contributed, 0), dealer: s.dealer, highBet: s.highBet, day: 0, votes: {}, speech: null,
    winner: s.stage === "completed" ? s.pots.flatMap((p) => p.winnerIds).filter((id, i, ids) => ids.indexOf(id) === i).join(",") : null, pots: s.pots,
    players: s.players.map((p) => ({ id: p.id, name: p.name, alive: !p.folded, folded: p.folded, action: p.action, stack: p.stack, bet: p.bet,
      ...(s.showdown && !p.folded ? { hole: p.hole, handName: HAND_NAMES[bestHand([...s.board, ...p.hole])[0]!] } : {}),
      ...(s.stage === "completed" ? { payout: p.stack - 1000 } : {}) })) };
}
export function pokerObservation(s: PokerState, id: string): GameObservation {
  const p = s.players.find((p) => p.id === id)!; const isYourTurn = s.players[s.actorIndex]?.id === id;
  const cost = Math.max(0, s.highBet - p.bet); const rights = canRaise(s, p);
  return { game: pokerView(s), yourId: id, isYourTurn, hole: p.hole, toCall: cost, minRaiseTo: s.highBet + s.minRaise, canRaise: rights,
    allowedActions: !isYourTurn ? [] : ["fold", cost ? "call" : "check", ...(rights && p.stack + p.bet >= s.highBet + s.minRaise ? ["raise"] : []), ...(rights || p.stack <= cost ? ["all_in"] : [])] };
}
