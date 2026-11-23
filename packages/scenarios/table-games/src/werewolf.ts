import { SeededRandom } from "../../../game-kernel/src/index.js";
import { RuleError, type GameFeed, type GameObservation, type GameView, type RosterPlayer, type WolfIntent, type WolfRole, type WolfState } from "./types.js";

export const ROLE_NAMES: Record<WolfRole, string> = { wolf: "狼人", villager: "村民", seer: "预言家", witch: "女巫", hunter: "猎人" };
export function createWerewolf(roster: RosterPlayer[], seed: number): WolfState {
  if (roster.length !== 9 || new Set(roster.map((p) => p.id)).size !== 9) throw new RuleError("狼人杀需要 9 位不同玩家。");
  const roles = new SeededRandom(seed).shuffle<WolfRole>(["wolf", "wolf", "wolf", "villager", "villager", "villager", "seer", "witch", "hunter"]);
  const s: WolfState = { kind: "werewolf", seed, players: roster.map((p, i) => ({ ...p, role: roles[i]!, alive: true, diedBy: null })),
    stage: "night", day: 1, queue: [], nightStep: "wolves", kills: {}, victimId: null, save: false, poisonId: null,
    antidote: true, poison: true, findings: {}, votes: {}, revealedVotes: {}, tiedIds: [], resume: "speech", winner: null, speech: null };
  s.queue = s.players.filter((p) => p.role === "wolf").map((p) => p.id); return s;
}
const living = (s: WolfState) => s.players.filter((p) => p.alive);
export function wolfWinner(s: WolfState): "village" | "wolves" | null {
  const wolves = living(s).filter((p) => p.role === "wolf").length; const good = living(s).length - wolves;
  return wolves === 0 ? "village" : wolves >= good ? "wolves" : null;
}
function finishIfWon(s: WolfState, feed: GameFeed[]): boolean {
  s.winner = wolfWinner(s);
  if (!s.winner) return false;
  s.stage = "completed"; s.queue = [];
  feed.push({ type: "system", text: `${s.winner === "village" ? "好人阵营" : "狼人阵营"}获胜，全部身份公开。` }); return true;
}
function nextNight(s: WolfState, feed: GameFeed[]): void {
  s.day++; s.stage = "night"; s.nightStep = "wolves"; s.kills = {}; s.victimId = null; s.save = false; s.poisonId = null;
  s.votes = {}; s.tiedIds = []; s.speech = null; s.queue = living(s).filter((p) => p.role === "wolf").map((p) => p.id);
  feed.push({ type: "system", text: `第 ${s.day} 夜 · 灯火熄灭，所有夜间行动保密。` });
}
function resumeAfterDeath(s: WolfState, feed: GameFeed[]): void {
  if (finishIfWon(s, feed)) return;
  if (s.resume === "next_night") nextNight(s, feed);
  else { s.stage = "speech"; s.queue = living(s).map((p) => p.id); }
}
function deaths(s: WolfState, victims: { id: string; cause: string }[], resume: WolfState["resume"], feed: GameFeed[]): void {
  s.resume = resume;
  let hunter: string | null = null;
  for (const victim of victims) {
    const p = s.players.find((p) => p.id === victim.id);
    if (!p?.alive) continue;
    p.alive = false; p.diedBy = victim.cause;
    feed.push({ type: "system", text: `${p.name}（${s.players.indexOf(p) + 1} 号）出局。` });
    if (p.role === "hunter" && victim.cause !== "poison") hunter = p.id;
  }
  if (hunter) { s.stage = "hunter"; s.queue = [hunter]; feed.push({ type: "system", text: "猎人可选择开枪或放弃。" }); }
  else resumeAfterDeath(s, feed);
}
function dawn(s: WolfState, feed: GameFeed[]): void {
  const victims: { id: string; cause: string }[] = [];
  if (s.victimId && !s.save) victims.push({ id: s.victimId, cause: s.victimId === s.poisonId ? "poison" : "wolves" });
  if (s.poisonId && !victims.some((p) => p.id === s.poisonId)) victims.push({ id: s.poisonId, cause: "poison" });
  feed.push({ type: "system", text: `第 ${s.day} 天 · ${victims.length ? "天亮了。" : "昨夜是平安夜。"}` });
  deaths(s, victims, "speech", feed);
}
function majority(s: WolfState, votes: Record<string, string | null>): string[] {
  const counts = new Map<string, number>();
  for (const target of Object.values(votes)) if (target) counts.set(target, (counts.get(target) ?? 0) + 1);
  const max = Math.max(0, ...counts.values());
  return s.players.filter((p) => counts.get(p.id) === max && max > 0).map((p) => p.id);
}
function advanceNight(s: WolfState, feed: GameFeed[]): void {
  if (s.queue.length) return;
  if (s.nightStep === "wolves") {
    s.victimId = majority(s, s.kills)[0] ?? null;
    s.nightStep = "seer"; s.queue = living(s).filter((p) => p.role === "seer").map((p) => p.id);
    if (s.queue.length) return;
  }
  if (s.nightStep === "seer") {
    s.nightStep = "witch"; s.queue = living(s).filter((p) => p.role === "witch").map((p) => p.id);
    if (s.queue.length) return;
  }
  dawn(s, feed);
}
export function actWerewolf(state: WolfState, actorId: string, intent: WolfIntent): { state: WolfState; feed: GameFeed[] } {
  const s = structuredClone(state); const actor = s.players.find((p) => p.id === actorId);
  if (!actor || s.stage === "completed" || s.queue[0] !== actorId) throw new RuleError("尚未轮到这位玩家行动。");
  const target = "targetId" in intent && intent.targetId !== null ? s.players.find((p) => p.id === intent.targetId) : null;
  if ("targetId" in intent && intent.targetId !== null && !target?.alive) throw new RuleError("目标必须仍在场。");
  const feed: GameFeed[] = [];
  if (s.stage === "night") {
    if (s.nightStep === "wolves" && intent.type === "wolf_kill") {
      if (actor.role !== "wolf" || target?.role === "wolf") throw new RuleError("狼人只能选择非狼目标。");
      s.kills[actorId] = intent.targetId;
    } else if (s.nightStep === "seer" && intent.type === "inspect") {
      if (actor.role !== "seer" || target?.id === actorId) throw new RuleError("预言家不能查验自己。");
      if (target) s.findings[target.id] = target.role === "wolf" ? "wolf" : "good";
    } else if (s.nightStep === "witch" && intent.type === "witch") {
      if (actor.role !== "witch") throw new RuleError("只有女巫可以使用药剂。");
      if (intent.save && intent.poisonId) throw new RuleError("每夜只能使用一种药。");
      if (intent.save && (!s.antidote || !s.victimId || s.victimId === actorId)) throw new RuleError("无法使用解药；本房规不允许自救。");
      const poisoned = intent.poisonId ? living(s).find((p) => p.id === intent.poisonId) : null;
      if (intent.poisonId && (!s.poison || !poisoned)) throw new RuleError("毒药或目标无效。");
      s.save = intent.save; s.poisonId = intent.poisonId;
      if (intent.save) s.antidote = false; if (intent.poisonId) s.poison = false;
    } else throw new RuleError("该夜间阶段不接受此行动。");
    s.queue.shift(); advanceNight(s, feed);
    // Do not emit the actor, role, target, or potion choice in public events.
  } else if (s.stage === "speech" || s.stage === "pk_speech") {
    if (intent.type !== "speak" || !intent.text.trim() || intent.text.length > 240) throw new RuleError("发言需要 1–240 字符。");
    s.speech = { actorId, text: intent.text.trim() }; feed.push({ type: "speech", actorId, text: intent.text.trim() });
    s.queue.shift();
    if (!s.queue.length) {
      s.stage = s.stage === "pk_speech" ? "pk_vote" : "vote"; s.votes = {};
      s.queue = living(s).filter((p) => s.stage !== "pk_vote" || !s.tiedIds.includes(p.id)).map((p) => p.id);
      feed.push({ type: "system", text: "发言结束，开始匿名投票。" });
      if (!s.queue.length) { feed.push({ type: "system", text: "无人拥有 PK 投票权，本日无人放逐。" }); nextNight(s, feed); }
    }
  } else if (s.stage === "vote" || s.stage === "pk_vote") {
    if (intent.type !== "vote" || target?.id === actorId || (target && s.stage === "pk_vote" && !s.tiedIds.includes(target.id))) throw new RuleError("只能投给合法候选人或弃票。");
    s.votes[actorId] = intent.targetId; s.queue.shift();
    feed.push({ type: "action", actorId, text: "已提交选票，计票后公开。" });
    if (!s.queue.length) {
      s.revealedVotes = { ...s.votes }; const leaders = majority(s, s.votes);
      if (leaders.length === 1) {
        feed.push({ type: "system", text: `${s.players.find((p) => p.id === leaders[0])!.name} 得票最多，被放逐。` });
        deaths(s, [{ id: leaders[0]!, cause: "exile" }], "next_night", feed);
      } else if (leaders.length > 1 && s.stage === "vote") {
        s.tiedIds = [...leaders]; s.stage = "pk_speech"; s.queue = [...leaders];
        feed.push({ type: "system", text: "最高票相同，平票玩家进行 PK 发言。" });
      } else { feed.push({ type: "system", text: "未产生唯一最高票，本日无人放逐。" }); nextNight(s, feed); }
    }
  } else if (s.stage === "hunter") {
    if (intent.type !== "shoot" || actor.role !== "hunter" || target?.id === actorId) throw new RuleError("猎人只能开枪或放弃。");
    if (target) { target.alive = false; target.diedBy = "hunter"; feed.push({ type: "action", actorId, text: `开枪带走 ${target.name}。` }); }
    else feed.push({ type: "action", actorId, text: "猎人放弃开枪。" });
    resumeAfterDeath(s, feed);
  } else throw new RuleError("无效阶段。");
  return { state: s, feed };
}
export function werewolfView(s: WolfState): GameView {
  return { kind: s.kind, stage: s.stage, actorId: s.stage === "night" ? null : s.queue[0] ?? null,
    board: [], pot: 0, dealer: null, highBet: 0, day: s.day, votes: s.revealedVotes, speech: s.speech, winner: s.winner, pots: [],
    players: s.players.map((p) => ({ id: p.id, name: p.name, alive: p.alive, action: !p.alive ? "已出局" : s.stage === "night" ? "闭眼" : s.queue[0] === p.id ? s.stage.includes("speech") ? "正在发言" : s.stage.includes("vote") ? "正在投票" : "准备开枪" : "倾听中",
      ...(s.stage === "completed" || (s.stage === "hunter" && s.queue[0] === p.id) ? { role: p.role } : {}) })) };
}
export function werewolfObservation(s: WolfState, id: string): GameObservation {
  const p = s.players.find((p) => p.id === id)!; const isYourTurn = s.queue[0] === id && s.stage !== "completed";
  const action = s.stage === "night" ? ({ wolves: "wolf_kill", seer: "inspect", witch: "witch" }[s.nightStep]) : s.stage === "hunter" ? "shoot" : s.stage.includes("speech") ? "speak" : "vote";
  return { game: werewolfView(s), yourId: id, role: p.role, isYourTurn, allowedActions: isYourTurn ? [action] : [],
    ...(p.role === "wolf" ? { teammates: s.players.filter((q) => q.role === "wolf").map((q) => q.id) } : {}),
    ...(p.role === "seer" ? { findings: s.findings } : {}),
    ...(p.role === "witch" ? { antidote: s.antidote, poison: s.poison, ...(s.stage === "night" && s.nightStep === "witch" ? { victimId: s.victimId } : {}) } : {}),
    ...(isYourTurn && s.stage === "night" ? { nightStep: s.nightStep } : {}),
    targets: !isYourTurn ? [] : living(s).filter((q) => q.id !== id && (action !== "wolf_kill" || q.role !== "wolf") && (s.stage !== "pk_vote" || s.tiedIds.includes(q.id))).map((q) => q.id) };
}
