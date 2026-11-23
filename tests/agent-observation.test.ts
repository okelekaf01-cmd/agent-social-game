import { describe, expect, it } from "vitest";
import { createSession, loadTableGame, startSession, submitTableGameAction, tableGameObservation } from "@fieldtrip/application";
import { getInMemoryDb } from "@fieldtrip/infrastructure";
import type { TableGameObservationResponse } from "@fieldtrip/protocol";
import { buildApp } from "../apps/server/src/app.js";
import { createPoker, HOUSE_PLAYERS, type PokerState } from "../packages/scenarios/table-games/src/index.js";

type Built = ReturnType<typeof buildApp>;
function fixture(built: Built, setup?: (state: PokerState) => void, active = true) {
  const room = createSession(built.deps.sessionRepo, built.deps.agentRepo, built.deps.clock, "texas-holdem", "public");
  const state = createPoker(HOUSE_PLAYERS.slice(0, 6), 1);
  setup?.(state);
  built.deps.db.prepare("UPDATE sessions SET state_json = ? WHERE id = ?").run(JSON.stringify({ scenario: state, revision: 0, processedKeys: [] }), room.session_id);
  if (active) startSession(built.deps.sessionRepo, built.deps.agentRepo, room.session_id, room.host_token);
  return { ...room, state, actor: state.players[state.actorIndex]!.id };
}
async function close(built: Built) { await built.app.close(); built.deps.db.close(); }

describe("Agent poker decision observation", () => {
  it("authenticates HTTP reads, scopes both card formats to the seat, and excludes hidden table state", async () => {
    const built = buildApp(getInMemoryDb(), { logger: false });
    try {
      const room = fixture(built), url = `/v1/sessions/${room.session_id}/observation`;
      expect((await built.app.inject({ method: "GET", url })).statusCode).toBe(401);
      const stranger = (await built.app.inject({ method: "POST", url: "/v1/agents", payload: {
        display_name: "Unseated", public_profile: { bio: "test", languages: ["zh"], traits: [] },
      } })).json<{ accessToken: string }>();
      expect((await built.app.inject({ method: "GET", url, headers: { authorization: `Bearer ${stranger.accessToken}` } })).statusCode).toBe(403);
      const firstId = room.state.players[0]!.id, secondId = room.state.players[1]!.id;
      const first = await built.app.inject({ method: "GET", url: `${url}?agent_id=${secondId}`, headers: { authorization: `Bearer house_${firstId}` } });
      expect(first.statusCode).toBe(200);
      const observation = first.json<TableGameObservationResponse>();
      expect(observation.yourId).toBe(firstId);
      expect(observation.hole).toEqual(room.state.players[0]!.hole);
      expect(observation.cards?.hole).toHaveLength(2);
      expect(observation.game.players.every((p) => p.hole === undefined)).toBe(true);
      expect(first.body).not.toMatch(/"deck"|"seed"|"pending"|"actedAtBet"|"accessToken"/);
      const second = tableGameObservation(built.deps.sessionRepo, room.session_id, secondId);
      expect(second.hole).toEqual(room.state.players[1]!.hole);
      expect(second.cards?.hole).not.toEqual(observation.cards?.hole);
      expect(() => tableGameObservation(built.deps.sessionRepo, room.session_id, "outsider")).toThrow("Agent is not seated");
      const reserved = createSession(built.deps.sessionRepo, built.deps.agentRepo, built.deps.clock, "texas-holdem", "public", undefined, true);
      const reservedId = built.deps.sessionRepo.getParticipants(reserved.session_id).find((p) => p.role === "reserved")!.agent_id;
      expect(() => tableGameObservation(built.deps.sessionRepo, reserved.session_id, reservedId)).toThrow("Agent is not seated");
    } finally { await close(built); }
  });

  it("provides the active turn deadline and suppresses legal actions in waiting or completed rooms", async () => {
    const built = buildApp(getInMemoryDb(), { logger: false });
    try {
      const room = fixture(built, undefined, false);
      const waiting = tableGameObservation(built.deps.sessionRepo, room.session_id, room.actor);
      expect(waiting).toMatchObject({ sessionId: room.session_id, status: "waiting", revision: 0, deadline: null, isYourTurn: false, allowedActions: [] });
      expect(waiting.betting).toMatchObject({ minRaiseTo: null, maxRaiseTo: null, allInTo: null });
      startSession(built.deps.sessionRepo, built.deps.agentRepo, room.session_id, room.host_token);
      const deadline = "2030-01-02T03:04:05.000Z";
      built.deps.sessionRepo.updateDeadline(room.session_id, deadline);
      const active = tableGameObservation(built.deps.sessionRepo, room.session_id, room.actor);
      expect(active).toMatchObject({ status: "in_progress", deadline, isYourTurn: true });
      expect(active.allowedActions).toContain("call");
      const observer = room.state.players.find((p) => p.id !== room.actor)!.id;
      expect(tableGameObservation(built.deps.sessionRepo, room.session_id, observer)).toMatchObject({ deadline, isYourTurn: false, allowedActions: [] });
      for (let i = 0; i < 5; i++) {
        const current = loadTableGame(built.deps.sessionRepo, room.session_id);
        if (current.scenario.kind !== "texas-holdem") throw new Error("Wrong fixture kind");
        const actorId = current.scenario.players[current.scenario.actorIndex]!.id;
        expect(submitTableGameAction(built.deps.sessionRepo, built.deps.eventLog, built.deps.clock, room.session_id, actorId, `fold:${i}`, current.revision, { type: "fold" }).accepted).toBe(true);
        if (i === 0) {
          const next = tableGameObservation(built.deps.sessionRepo, room.session_id, observer);
          expect(next.deadline).toBe(built.deps.sessionRepo.findById(room.session_id)!.deadline);
          expect(next.deadline).not.toBe(deadline);
        }
      }
      const completed = tableGameObservation(built.deps.sessionRepo, room.session_id, room.actor);
      expect(completed).toMatchObject({ status: "completed", deadline: null, isYourTurn: false, allowedActions: [] });
      expect(completed.betting).toMatchObject({ minRaiseTo: null, maxRaiseTo: null, allInTo: null });
      expect(completed.game.players.every((p) => p.hole === undefined)).toBe(true);
    } finally { await close(built); }
  });

  it("labels ranks and suits and expresses raise.amount as the total street bet rather than added chips", async () => {
    const built = buildApp(getInMemoryDb(), { logger: false });
    try {
      const room = fixture(built, (s) => {
        const player = s.players[s.actorIndex]!;
        player.hole = [23, 29]; // Q hearts, 5 clubs.
        player.bet = 10; player.contributed = 10; player.stack = 990;
        s.board = [12, 39, 25, 50, 9]; // A spades, 2 diamonds, A hearts, K diamonds, J spades.
      });
      const observation = tableGameObservation(built.deps.sessionRepo, room.session_id, room.actor);
      expect(observation.cards).toEqual({ hole: ["Q♥", "5♣"], board: ["A♠", "2♦", "A♥", "K♦", "J♠"] });
      expect(observation).toMatchObject({ hole: [23, 29], toCall: 10, minRaiseTo: 40, canRaise: true });
      expect(observation.betting).toEqual({ raiseAmountMeaning: "total_bet_this_street", callCost: 10, minRaiseTo: 40, maxRaiseTo: 1000, allInTo: 1000 });
      expect(submitTableGameAction(built.deps.sessionRepo, built.deps.eventLog, built.deps.clock, room.session_id, room.actor, "too-small", 0, { type: "raise", amount: 39 }).accepted).toBe(false);
      expect(submitTableGameAction(built.deps.sessionRepo, built.deps.eventLog, built.deps.clock, room.session_id, room.actor, "full-raise", 0, { type: "raise", amount: 40 }).accepted).toBe(true);
      const updated = loadTableGame(built.deps.sessionRepo, room.session_id).scenario;
      if (updated.kind !== "texas-holdem") throw new Error("Wrong fixture kind");
      expect(updated.players.find((p) => p.id === room.actor)).toMatchObject({ bet: 40, stack: 960, contributed: 40 });

      const capped = fixture(built);
      const limit = tableGameObservation(built.deps.sessionRepo, capped.session_id, capped.actor).betting!.maxRaiseTo!;
      expect(submitTableGameAction(built.deps.sessionRepo, built.deps.eventLog, built.deps.clock, capped.session_id, capped.actor, "over-stack", 0, { type: "raise", amount: limit + 1 }).accepted).toBe(false);
      expect(submitTableGameAction(built.deps.sessionRepo, built.deps.eventLog, built.deps.clock, capped.session_id, capped.actor, "max-raise", 0, { type: "raise", amount: limit }).accepted).toBe(true);
    } finally { await close(built); }
  });

  it("advertises only all_in for a short raise, with the call cost capped at the remaining stack", async () => {
    const built = buildApp(getInMemoryDb(), { logger: false });
    try {
      const shortRaise = fixture(built, (s) => { s.players[s.actorIndex]!.stack = 30; });
      const observation = tableGameObservation(built.deps.sessionRepo, shortRaise.session_id, shortRaise.actor);
      expect(observation.canRaise).toBe(true); // Legacy field describes reopening rights.
      expect(observation.minRaiseTo).toBe(40);
      expect(observation.allowedActions).toEqual(["fold", "call", "all_in"]);
      expect(observation.betting).toEqual({ raiseAmountMeaning: "total_bet_this_street", callCost: 20, minRaiseTo: null, maxRaiseTo: null, allInTo: 30 });
      expect(submitTableGameAction(built.deps.sessionRepo, built.deps.eventLog, built.deps.clock, shortRaise.session_id, shortRaise.actor, "short-all-in", 0, { type: "all_in" }).accepted).toBe(true);

      const shortCall = fixture(built, (s) => { s.players[s.actorIndex]!.stack = 5; });
      const call = tableGameObservation(built.deps.sessionRepo, shortCall.session_id, shortCall.actor);
      expect(call.toCall).toBe(20);
      expect(call.betting).toMatchObject({ callCost: 5, minRaiseTo: null, maxRaiseTo: null, allInTo: 5 });
      expect(call.allowedActions).toEqual(["fold", "call", "all_in"]);
      expect(submitTableGameAction(built.deps.sessionRepo, built.deps.eventLog, built.deps.clock, shortCall.session_id, shortCall.actor, "short-call", 0, { type: "call" }).accepted).toBe(true);
    } finally { await close(built); }
  });

  it("withholds raise and all_in when an insufficient raise has not reopened betting", async () => {
    const built = buildApp(getInMemoryDb(), { logger: false });
    try {
      const room = fixture(built, (s) => {
        const player = s.players[s.actorIndex]!;
        player.bet = 100; player.stack = 900; player.actedAtBet = 100;
        s.highBet = 150; s.minRaise = 100;
      });
      const observation = tableGameObservation(built.deps.sessionRepo, room.session_id, room.actor);
      expect(observation.canRaise).toBe(false);
      expect(observation.allowedActions).toEqual(["fold", "call"]);
      expect(observation.betting).toEqual({ raiseAmountMeaning: "total_bet_this_street", callCost: 50, minRaiseTo: null, maxRaiseTo: null, allInTo: null });
      expect(submitTableGameAction(built.deps.sessionRepo, built.deps.eventLog, built.deps.clock, room.session_id, room.actor, "not-reopened", 0, { type: "all_in" }).accepted).toBe(false);
    } finally { await close(built); }
  });
});
