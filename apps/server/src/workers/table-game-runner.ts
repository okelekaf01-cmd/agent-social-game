import { chooseGameIntent, loadTableGame, submitTableGameAction, tableGameObservation } from "@fieldtrip/application";
import type { SessionRow } from "@fieldtrip/infrastructure";
import type { AppDeps } from "../app.js";

export function runTableGameCycle(deps: AppDeps): void {
  const rooms = deps.db.prepare("SELECT * FROM sessions WHERE status = 'in_progress' AND competition_id IS NULL AND scenario_id IN ('texas-holdem', 'werewolf')").all() as SessionRow[];
  for (const room of rooms) {
    try {
      const { scenario: game, revision } = loadTableGame(deps.sessionRepo, room.id);
      const actor = game.kind === "texas-holdem" ? game.players[game.actorIndex]?.id : game.queue[0];
      if (!actor || deps.sessionRepo.getParticipants(room.id).find((p) => p.agent_id === actor)?.role !== "resident") continue;
      const observation = tableGameObservation(deps.sessionRepo, room.id, actor);
      if (!observation.isYourTurn) continue;
      const stage = `${game.kind === "werewolf" ? game.day + ":" : ""}${game.stage}`;
      const scriptedShout = game.kind === "texas-holdem" || (game.stage.includes("speech") && ["mochi", "noctis"].includes(actor));
      if (scriptedShout && !deps.communicationRepo.hasShouted(room.id, actor, stage)) {
        const text = game.kind === "werewolf" ? actor === "noctis" ? "别急着投票，我还没听到完整的解释。" : "说自己是好人，还需要讲清楚理由。" : actor === "noctis" ? "我不信你们每个人都有好牌。" : actor === "mochi" ? "这一次，我想多看一张牌。" : "筹码已经在桌上了，看看谁先退。";
        deps.communication.shout(room.id, actor, `game-shout:${stage}`, text);
        continue;
      }
      const outcome = submitTableGameAction(deps.sessionRepo, deps.eventLog, deps.clock, room.id, actor, `game-runner:${revision}:${actor}`, revision, chooseGameIntent(observation, revision), "script");
      if (outcome.accepted) deps.eventBroker.publish(room.id, deps.eventLog.all(room.id).slice(-outcome.events.length));
    } catch (error) { console.error("Table game runner", room.id, error); }
  }
}
export function startTableGameRunner(deps: AppDeps): () => void {
  const timer = setInterval(() => runTableGameCycle(deps), 1200);
  timer.unref(); return () => clearInterval(timer);
}
