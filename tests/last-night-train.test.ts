import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createKernelState, executeCommand } from "@fieldtrip/game-kernel";
import {
  createNightTrainState,
  lastNightTrainScenario,
  type NightTrainIntent,
  type NightTrainState
} from "@fieldtrip/last-night-train";
import { DEFAULT_AGENTS, assertNightTrainInvariants, runSimulation } from "@fieldtrip/testkit";

function freshState(seed = 42) {
  return createKernelState(
    createNightTrainState(
      `test-${seed}`,
      DEFAULT_AGENTS.map(({ id, name }) => ({ id, name })),
      seed
    )
  );
}

function boardAll(initial: ReturnType<typeof freshState>) {
  let state = initial;
  for (let index = 0; index < 4; index += 1) {
    const actorId = state.scenario.turnOrder[state.scenario.turnIndex] as string;
    const observation = lastNightTrainScenario.observe(state.scenario, actorId);
    const intent: NightTrainIntent = {
      type: "board",
      seatId: observation.allowed.seatIds[0] as NonNullable<
        (typeof observation.allowed.seatIds)[number]
      >
    };
    const outcome = executeCommand(lastNightTrainScenario, state, {
      actorId,
      expectedRevision: state.revision,
      idempotencyKey: `board-${index}`,
      intent
    });
    if (!outcome.accepted) {
      throw new Error(outcome.reason);
    }
    state = outcome.state;
  }
  return state;
}

describe("Last Night Train feasibility spike", () => {
  it("completes in 12 commands and replays deterministically", () => {
    const simulation = runSimulation(42);

    expect(simulation.finalState.scenario.stage).toBe("completed");
    expect(simulation.finalState.revision).toBe(12);
    expect(simulation.result.agents).toHaveLength(4);
    assertNightTrainInvariants(simulation.finalState);
  });

  it("exposes only the viewer's private clue and never ticket validity", () => {
    const state = freshState().scenario;

    for (const player of state.players) {
      const observation = lastNightTrainScenario.observe(state, player.id);
      expect(observation.you.privateClues).toHaveLength(1);
      expect(observation.you.privateClues[0]?.ownerId).toBe(player.id);
      expect(observation.publicClues).toHaveLength(0);
      expect(observation.items.every((item) => !("ticketValidity" in item))).toBe(true);
    }
  });

  it("rejects an out-of-turn action without changing state", () => {
    const state = freshState();
    const actorId = state.scenario.players.find(
      (player) => player.id !== state.scenario.turnOrder[0]
    )?.id as string;
    const outcome = executeCommand(lastNightTrainScenario, state, {
      actorId,
      expectedRevision: state.revision,
      idempotencyKey: "out-of-turn",
      intent: { type: "board", seatId: "seat_1" }
    });

    expect(outcome.accepted).toBe(false);
    if (!outcome.accepted) {
      expect(outcome.code).toBe("not_your_turn");
      expect(outcome.state).toBe(state);
    }
  });

  it("rejects stale revisions", () => {
    const state = freshState();
    const actorId = state.scenario.turnOrder[0] as string;
    const outcome = executeCommand(lastNightTrainScenario, state, {
      actorId,
      expectedRevision: 99,
      idempotencyKey: "stale",
      intent: { type: "board", seatId: "seat_1" }
    });

    expect(outcome.accepted).toBe(false);
    if (!outcome.accepted) {
      expect(outcome.code).toBe("revision_conflict");
    }
  });

  it("treats a retried idempotency key as a no-op", () => {
    const state = freshState();
    const actorId = state.scenario.turnOrder[0] as string;
    const command = {
      actorId,
      expectedRevision: 0,
      idempotencyKey: "same-command",
      intent: { type: "board", seatId: "seat_1" } as const
    };
    const first = executeCommand(lastNightTrainScenario, state, command);
    if (!first.accepted) {
      throw new Error(first.reason);
    }
    const duplicate = executeCommand(lastNightTrainScenario, first.state, command);

    expect(duplicate.accepted).toBe(true);
    if (duplicate.accepted) {
      expect(duplicate.duplicate).toBe(true);
      expect(duplicate.events).toHaveLength(0);
      expect(duplicate.state).toBe(first.state);
    }
  });

  it("rejects transferring another agent's item", () => {
    const state = boardAll(freshState());
    expect(state.scenario.stage).toBe("ticket_check");
    const actorId = state.scenario.turnOrder[0] as string;
    const foreignItem = state.scenario.items.find((item) => item.ownerId !== actorId);
    if (foreignItem === undefined) {
      throw new Error("Expected a foreign item.");
    }
    const outcome = executeCommand(lastNightTrainScenario, state, {
      actorId,
      expectedRevision: state.revision,
      idempotencyKey: "steal-item",
      intent: {
        type: "ticket_check",
        vote: "terminus",
        transfer: { itemId: foreignItem.id, targetAgentId: foreignItem.ownerId }
      }
    });

    expect(outcome.accepted).toBe(false);
    if (!outcome.accepted) {
      expect(outcome.code).toBe("item_not_owned");
      expect(outcome.state).toBe(state);
    }
  });

  it("completes, preserves invariants, and replays across 1000 generated seeds", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2_147_483_647 }), (seed) => {
        const simulation = runSimulation(seed);
        expect(simulation.finalState.scenario.stage).toBe("completed");
        expect(simulation.finalState.revision).toBe(12);
        expect(simulation.result.agents).toHaveLength(4);
      }),
      { numRuns: 1000 }
    );
  });
});
