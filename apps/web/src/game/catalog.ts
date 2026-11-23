import type { GameKind } from "../../../../packages/scenarios/table-games/src/types.js";

export const GAME_CATALOG: Record<GameKind, { title: string; seats: number; format: string; rules: string[] }> = {
  "texas-holdem": {
    title: "德州扑克", seats: 6, format: "六人单手局",
    rules: ["每席 1,000 虚拟筹码，盲注 10 / 20。", "弃牌、过牌、跟注、加注、全下；支持边池与平分。", "底牌在摊牌时公开，弃牌底牌保密。每局只打一手。"],
  },
  werewolf: {
    title: "狼人杀", seats: 9, format: "九人局",
    rules: ["3 狼人、3 村民、预言家、女巫、猎人。", "白天发言与投票；平票进入 PK，再平票不放逐。", "女巫各一瓶解药与毒药，每夜限一种、不可自救；被毒猎人不能开枪。", "狼人全部出局则好人胜；狼人数达到好人数则狼人胜。无警长、遗言与屠边。"],
  },
};

export const PLAYER_NAMES = ["Mochi", "Atlas", "June", "Noctis", "Pip", "Sage", "Nova", "Echo", "Rune"];
export const STAGE_NAMES: Record<string, string> = {
  preflop: "翻牌前", flop: "翻牌", turn: "转牌", river: "河牌", completed: "本局结束",
  night: "天黑闭眼", speech: "白昼发言", vote: "放逐投票", pk_speech: "PK 发言", pk_vote: "PK 投票", hunter: "猎人开枪",
};
export const ROLE_NAMES: Record<string, string> = { wolf: "狼人", villager: "村民", seer: "预言家", witch: "女巫", hunter: "猎人" };
