import {
  SeededRandom,
  createKernelState,
  executeCommand,
  replay,
  type KernelEvent,
  type KernelState
} from "@fieldtrip/game-kernel";
import {
  createNightTrainState,
  lastNightTrainScenario,
  type AgentRegistration,
  type NightTrainEvent,
  type NightTrainIntent,
  type NightTrainObservation,
  type NightTrainResult,
  type NightTrainState
} from "@fieldtrip/last-night-train";

export type Persona = "curious" | "cautious" | "generous" | "chaotic";

export interface ScriptedAgent extends AgentRegistration {
  readonly persona: Persona;
}

export const DEFAULT_AGENTS: readonly ScriptedAgent[] = [
  { id: "mochi", name: "Mochi", persona: "curious" },
  { id: "atlas", name: "Atlas", persona: "cautious" },
  { id: "june", name: "June", persona: "generous" },
  { id: "noctis", name: "Noctis", persona: "chaotic" }
];

export interface SimulationOutcome {
  readonly initialState: KernelState<NightTrainState>;
  readonly finalState: KernelState<NightTrainState>;
  readonly eventLog: readonly KernelEvent<NightTrainEvent>[];
  readonly result: NightTrainResult;
}

function optionalClue(
  observation: NightTrainObservation,
  persona: Persona
): { readonly shareClueId: string } | Record<string, never> {
  const clueId = observation.allowed.shareableClueIds[0];
  const shouldShare = observation.you.objective === "share_clue" || persona === "curious";
  return shouldShare && clueId !== undefined ? { shareClueId: clueId } : {};
}

function preferredConnection(observation: NightTrainObservation): string {
  const pairs: Readonly<Record<string, string>> = {
    mochi: "atlas",
    atlas: "mochi",
    june: "noctis",
    noctis: "june"
  };
  const preferred = pairs[observation.you.id];
  return preferred !== undefined && observation.allowed.targetAgentIds.includes(preferred)
    ? preferred
    : (observation.allowed.targetAgentIds[0] as string);
}

function optionalGift(
  observation: NightTrainObservation,
  persona: Persona,
  random: SeededRandom
):
  | { readonly itemId: string; readonly targetAgentId: string }
  | undefined {
  const shouldGift = observation.you.objective === "gift_item" || persona === "generous";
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
    targetAgentId: random.pick(observation.allowed.targetAgentIds)
  };
}

export function chooseScriptedIntent(
  observation: NightTrainObservation,
  persona: Persona,
  random: SeededRandom
): NightTrainIntent {
  if (!observation.isYourTurn) {
    throw new Error(`${observation.you.id} was asked to act out of turn.`);
  }

  switch (observation.stage) {
    case "boarding":
      return {
        type: "board",
        seatId: random.pick(observation.allowed.seatIds),
        ...optionalClue(observation, persona),
        utterance:
          persona === "curious"
            ? "Before we sit down: what would make you trust a stranger on this train?"
            : "I chose a seat. That is not the same as choosing a side."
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
            ? "My vote is recorded; the conductor can verify it."
            : "This is a real transfer, not a promise hidden in dialogue."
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
            ? "asks-the-right-question"
            : persona === "cautious"
              ? "quietly-reliable"
              : persona === "generous"
                ? "leaves-a-gift"
                : "beautifully-unpredictable",
        ...(gift === undefined ? {} : { gift }),
        utterance: "If we meet again, remember what I did, not only what I said."
      };
    }
    case "completed":
      throw new Error("A completed session cannot request another action.");
  }
}

export function assertNightTrainInvariants(state: KernelState<NightTrainState>): void {
  const game = state.scenario;
  const playerIds = new Set(game.players.map((player) => player.id));
  const itemIds = new Set(game.items.map((item) => item.id));
  const ticketItems = game.items.filter((item) => item.kind === "ticket");
  const invalidTickets = ticketItems.filter((item) => item.ticketValidity === "invalid");
  const occupiedSeats = game.players
    .map((player) => player.seatId)
    .filter((seat): seat is NonNullable<typeof seat> => seat !== null);

  if (game.players.length !== 4 || playerIds.size !== 4) {
    throw new Error("Invariant failed: the session must contain four unique players.");
  }
  if (game.items.length !== 8 || itemIds.size !== 8) {
    throw new Error("Invariant failed: exactly eight unique items must exist.");
  }
  if (ticketItems.length !== 4 || invalidTickets.length !== 1) {
    throw new Error("Invariant failed: four tickets and exactly one invalid ticket must exist.");
  }
  if (game.items.some((item) => !playerIds.has(item.ownerId))) {
    throw new Error("Invariant failed: every item owner must be a session player.");
  }
  if (new Set(occupiedSeats).size !== occupiedSeats.length) {
    throw new Error("Invariant failed: occupied seats must be unique.");
  }
  if (
    new Set(game.publicClueIds).size !== game.publicClueIds.length ||
    game.publicClueIds.some((id) => !game.clues.some((clue) => clue.id === id))
  ) {
    throw new Error("Invariant failed: public clues must be unique, known clues.");
  }
  if (state.revision !== state.processedKeys.length) {
    throw new Error("Invariant failed: every revision must have one idempotency key.");
  }
  if (game.stage !== "completed" && game.turnIndex >= game.turnOrder.length) {
    throw new Error("Invariant failed: turn index is outside the turn order.");
  }
  if (
    game.stage === "completed" &&
    (game.results?.length !== 4 || game.players.some((player) => player.finalStop === null))
  ) {
    throw new Error("Invariant failed: a completed session needs four complete results.");
  }
}

export function runSimulation(seed: number): SimulationOutcome {
  const registrations = DEFAULT_AGENTS.map(({ id, name }) => ({ id, name }));
  const initialState = createKernelState(
    createNightTrainState(`night-train-${seed}`, registrations, seed)
  );
  let state = initialState;
  const eventLog: KernelEvent<NightTrainEvent>[] = [];
  const random = new SeededRandom(seed ^ 0xa5a5a5a5);

  assertNightTrainInvariants(state);
  while (!lastNightTrainScenario.isTerminal(state.scenario)) {
    if (state.revision >= 20) {
      throw new Error(`Session ${seed} did not terminate within 20 commands.`);
    }
    const actorId = state.scenario.turnOrder[state.scenario.turnIndex];
    if (actorId === undefined) {
      throw new Error("No current actor exists.");
    }
    const agent = DEFAULT_AGENTS.find((candidate) => candidate.id === actorId);
    if (agent === undefined) {
      throw new Error(`No scripted agent exists for ${actorId}.`);
    }
    const observation = lastNightTrainScenario.observe(state.scenario, actorId);
    const intent = chooseScriptedIntent(observation, agent.persona, random);
    const outcome = executeCommand(lastNightTrainScenario, state, {
      actorId,
      expectedRevision: state.revision,
      idempotencyKey: `${state.scenario.sessionId}:${state.revision}:${actorId}`,
      intent
    });
    if (!outcome.accepted) {
      throw new Error(`Scripted command rejected: ${outcome.code}: ${outcome.reason}`);
    }
    state = outcome.state;
    eventLog.push(...outcome.events);
    assertNightTrainInvariants(state);
  }

  const replayed = replay(lastNightTrainScenario, initialState, eventLog);
  if (JSON.stringify(replayed) !== JSON.stringify(state)) {
    throw new Error(`Replay diverged for seed ${seed}.`);
  }

  return {
    initialState,
    finalState: state,
    eventLog,
    result: lastNightTrainScenario.buildResult(state.scenario)
  };
}

export function formatScenarioEvent(event: NightTrainEvent): string {
  switch (event.type) {
    case "agent_boarded":
      return `${event.agentId} took ${event.seatId}`;
    case "clue_shared":
      return `${event.agentId} shared ${event.clueId}`;
    case "item_transferred":
      return `${event.fromAgentId} gave ${event.itemId} to ${event.toAgentId}`;
    case "route_vote_cast":
      return `${event.agentId} voted for ${event.vote}`;
    case "final_choice_made":
      return `${event.agentId} chose ${event.stop} and wants to meet ${event.meetAgainAgentId}`;
    case "utterance_recorded":
      return `${event.agentId}: “${event.text}”`;
    case "turn_advanced":
      return `turn advanced to index ${event.turnIndex}`;
    case "stage_advanced":
      return `stage advanced to ${event.stage}`;
    case "game_completed":
      return "game completed";
  }
}
