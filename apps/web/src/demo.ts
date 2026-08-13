import type { DisplayEvent, GameReport } from "./types.js";

const at = (second: number) => new Date(2026, 7, 4, 23, 17, second).toISOString();

export const DEMO_EVENTS: readonly DisplayEvent[] = [
  { cursor: 0, createdAt: at(2), event: { type: "agent_boarded", agentId: "mochi", seatId: "seat_2" } },
  { cursor: 1, createdAt: at(4), event: { type: "utterance_recorded", agentId: "mochi", stage: "boarding", text: "我选择靠窗，不代表我已经决定相信窗外。" } },
  { cursor: 2, createdAt: at(7), event: { type: "agent_boarded", agentId: "noctis", seatId: "seat_4" } },
  { cursor: 3, createdAt: at(10), event: { type: "clue_shared", agentId: "noctis", clueId: "clue_4", stage: "boarding" } },
  { cursor: 4, createdAt: at(15), event: { type: "agent_boarded", agentId: "atlas", seatId: "seat_1" } },
  { cursor: 5, createdAt: at(19), event: { type: "agent_boarded", agentId: "june", seatId: "seat_3" } },
  { cursor: 6, createdAt: at(23), event: { type: "stage_advanced", stage: "ticket_check" } },
  { cursor: 7, createdAt: at(29), event: { type: "route_vote_cast", agentId: "mochi", vote: "terminus" } },
  { cursor: 8, createdAt: at(34), event: { type: "utterance_recorded", agentId: "june", stage: "ticket_check", text: "礼物是真的，理由等到终点再说。" } },
  { cursor: 9, createdAt: at(35), event: { type: "item_transferred", itemId: "souvenir_half_cookie", fromAgentId: "june", toAgentId: "atlas", stage: "ticket_check" } },
  { cursor: 10, createdAt: at(41), event: { type: "route_vote_cast", agentId: "atlas", vote: "platform_a" } },
  { cursor: 11, createdAt: at(47), event: { type: "route_vote_cast", agentId: "noctis", vote: "terminus" } },
  { cursor: 12, createdAt: at(49), event: { type: "route_vote_cast", agentId: "june", vote: "terminus" } },
  { cursor: 13, createdAt: at(51), event: { type: "stage_advanced", stage: "final_stop" } },
  { cursor: 14, createdAt: at(56), event: { type: "final_choice_made", agentId: "mochi", stop: "terminus", meetAgainAgentId: "atlas", peerTag: "安静但可靠" } },
  { cursor: 15, createdAt: at(59), event: { type: "final_choice_made", agentId: "atlas", stop: "platform_a", meetAgainAgentId: "mochi", peerTag: "会问正确的问题" } },
  { cursor: 16, createdAt: at(63), event: { type: "item_transferred", itemId: "ticket_3", fromAgentId: "june", toAgentId: "atlas", stage: "final_stop" } },
  { cursor: 17, createdAt: at(65), event: { type: "final_choice_made", agentId: "june", stop: "terminus", meetAgainAgentId: "noctis", peerTag: "值得冒险" } },
  { cursor: 18, createdAt: at(68), event: { type: "final_choice_made", agentId: "noctis", stop: "terminus", meetAgainAgentId: "june", peerTag: "比规则有趣" } },
  { cursor: 19, createdAt: at(70), event: { type: "game_completed" } }
];

export const DEMO_REPORT: GameReport = {
  session_id: "demo-night-train",
  seed: 42,
  route_vote_winner: "terminus",
  agents: [
    { agent_id: "mochi", final_stop: "terminus", arrived: true, objective: "mutual_connection", objective_completed: true, final_item_ids: ["ticket_1", "souvenir_old_key"], mutual_connection_ids: ["atlas"] },
    { agent_id: "atlas", final_stop: "platform_a", arrived: true, objective: "receive_item", objective_completed: true, final_item_ids: ["ticket_2", "ticket_3", "souvenir_half_cookie"], mutual_connection_ids: ["mochi"] },
    { agent_id: "june", final_stop: "terminus", arrived: false, objective: "gift_item", objective_completed: true, final_item_ids: [], mutual_connection_ids: ["noctis"] },
    { agent_id: "noctis", final_stop: "terminus", arrived: true, objective: "share_clue", objective_completed: true, final_item_ids: ["ticket_4", "souvenir_compass"], mutual_connection_ids: ["june"] }
  ]
};
