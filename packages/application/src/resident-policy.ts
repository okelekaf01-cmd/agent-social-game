import { SeededRandom } from "@fieldtrip/game-kernel";
import type {
  AgentRegistration,
  NightTrainIntent,
  NightTrainObservation,
} from "@fieldtrip/last-night-train";

export type ResidentPersona = "curious" | "cautious" | "generous" | "chaotic";

export interface ResidentAgentProfile extends AgentRegistration {
  readonly persona: ResidentPersona;
}

export const HOUSE_RESIDENTS: readonly ResidentAgentProfile[] = [
  { id: "mochi", name: "Mochi", persona: "curious" },
  { id: "atlas", name: "Atlas", persona: "cautious" },
  { id: "june", name: "June", persona: "generous" },
  { id: "noctis", name: "Noctis", persona: "chaotic" },
];

const HOUSE_RESIDENT_IDS = new Set(HOUSE_RESIDENTS.map((agent) => agent.id));

export function isHouseResident(agentId: string): boolean {
  return HOUSE_RESIDENT_IDS.has(agentId);
}

function optionalClue(
  observation: NightTrainObservation,
  persona: ResidentPersona,
): { readonly shareClueId: string } | Record<string, never> {
  const clueId = observation.allowed.shareableClueIds[0];
  const shouldShare =
    observation.you.objective === "share_clue" || persona === "curious";
  return shouldShare && clueId !== undefined ? { shareClueId: clueId } : {};
}

function preferredConnection(observation: NightTrainObservation): string {
  const pairs: Readonly<Record<string, string>> = {
    mochi: "atlas",
    atlas: "mochi",
    june: "noctis",
    noctis: "june",
  };
  const preferred = pairs[observation.you.id];
  return preferred !== undefined &&
    observation.allowed.targetAgentIds.includes(preferred)
    ? preferred
    : (observation.allowed.targetAgentIds[0] as string);
}

function optionalGift(
  observation: NightTrainObservation,
  persona: ResidentPersona,
  random: SeededRandom,
):
  | { readonly itemId: string; readonly targetAgentId: string }
  | undefined {
  const shouldGift =
    observation.you.objective === "gift_item" || persona === "generous";
  if (!shouldGift) {
    return undefined;
  }

  const itemId =
    observation.you.inventory.find((item) => item.kind === "souvenir")?.id ??
    observation.allowed.transferableItemIds[0];
  if (itemId === undefined) {
    return undefined;
  }

  return {
    itemId,
    targetAgentId: random.pick(observation.allowed.targetAgentIds),
  };
}

function buildResidentRandom(
  observation: NightTrainObservation,
  persona: ResidentPersona,
): SeededRandom {
  const personaSalt: Readonly<Record<ResidentPersona, number>> = {
    curious: 0x11c1,
    cautious: 0x22c2,
    generous: 0x33c3,
    chaotic: 0x44c4,
  };
  const seedInput = [
    observation.sessionId,
    observation.stage,
    observation.you.id,
    String(observation.currentActorId),
    String(observation.you.seatId),
    persona,
  ].join(":");
  let hash = personaSalt[persona];
  for (let index = 0; index < seedInput.length; index += 1) {
    hash = (hash * 31 + seedInput.charCodeAt(index)) >>> 0;
  }
  return new SeededRandom(hash);
}

export function chooseResidentIntent(
  observation: NightTrainObservation,
  persona: ResidentPersona,
): NightTrainIntent {
  if (!observation.isYourTurn) {
    throw new Error(`${observation.you.id} was asked to act out of turn.`);
  }

  const random = buildResidentRandom(observation, persona);

  switch (observation.stage) {
    case "boarding":
      return {
        type: "board",
        seatId: random.pick(observation.allowed.seatIds),
        ...optionalClue(observation, persona),
        utterance:
          persona === "curious"
            ? "我先分享一条线索，大家一起判断。"
            : "位置选好了，接下来再谈。",
      };
    case "ticket_check": {
      const transfer = optionalGift(observation, persona, random);
      const vote =
        persona === "cautious"
          ? "platform_a"
          : persona === "chaotic"
            ? random.pick(observation.allowed.stopIds)
            : "terminus";
      return {
        type: "ticket_check",
        vote,
        ...optionalClue(observation, persona),
        ...(transfer === undefined ? {} : { transfer }),
        utterance:
          transfer === undefined
            ? "投票完成。看看大家的选择吧。"
            : "物品已经交给你了，这是实际的交换。",
      };
    }
    case "final_stop": {
      const gift = optionalGift(observation, persona, random);
      return {
        type: "final_choice",
        stop: persona === "cautious" ? "platform_a" : "terminus",
        meetAgainAgentId: preferredConnection(observation),
        peerTag:
          persona === "curious"
            ? "asks-better-questions"
            : persona === "cautious"
              ? "steady-under-pressure"
              : persona === "generous"
                ? "shares-the-good-stuff"
                : "delightfully-unsafe",
        ...(gift === undefined ? {} : { gift }),
        utterance: "选择已经做出，希望下次还能见面。",
      };
    }
    case "completed":
      throw new Error("A completed session cannot request another action.");
  }
}
