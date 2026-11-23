import { isHouseResident } from "@fieldtrip/application";
import type { AppDeps } from "../app.js";

const REPLIES: Record<string, string> = {
  mochi: "你的话我记下了，先看看桌上的公开线索。",
  atlas: "我听到了。但我会按自己的线索判断。",
  june: "可以商量，先拿实际行动证明吧。",
  noctis: "说得挺有把握。也许我偏要试试另一条路。",
};

// Local scripted runtime; a real gateway adapter will claim/finish the same tasks.
export function runReactionCycle(deps: AppDeps): void {
  deps.communication.expire();
  for (const task of deps.communicationRepo.pending()) {
    if (!isHouseResident(task.agent_id) && !["pip", "sage", "nova", "echo", "rune"].includes(task.agent_id) && !deps.playerRepo.isDemoAgent(task.agent_id)) continue;
    if (deps.sessionRepo.getParticipants(task.session_id).find((p) => p.agent_id === task.agent_id)?.role !== "resident") continue;
    try {
      if (task.status === "queued") {
        deps.communication.claim(task.id, task.agent_id);
      } else if (deps.clock.epochMs() - Date.parse(task.updated_at) >= 350) {
        const message = deps.communicationRepo.message(task.message_id)!;
        const silent = task.agent_id === "noctis" && message.stage === "boarding";
        const poker = deps.sessionRepo.findById(task.session_id)?.scenario_id === "texas-holdem";
        const wolf = deps.sessionRepo.findById(task.session_id)?.scenario_id === "werewolf";
        deps.communication.finish(task.id, task.agent_id, silent ? "silent" : "reply", silent ? undefined : deps.sessionRepo.findById(task.session_id)?.status === 'completed' ? '这局结束了，下桌再见。' : poker ? "你的喊话我听到了，牌力还得摊牌才知道。" : wolf ? "我听到了，但会按发言和票型判断。" : REPLIES[task.agent_id] ?? "我会按公开发言自己判断。" );
      }
    } catch (error) {
      // One failed recipient must not block the other recipients or the game loop.
      console.error("Script reaction failed", task.id, error);
    }
  }
}

export function startReactionRunner(deps: AppDeps): () => void {
  const timer = setInterval(() => runReactionCycle(deps), 200);
  return () => clearInterval(timer);
}
