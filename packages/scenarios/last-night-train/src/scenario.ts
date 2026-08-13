import {
  SeededRandom,
  type AgentId,
  type Command,
  type Decision,
  type Scenario,
  type SessionId
} from "@fieldtrip/game-kernel";
import type {
  AgentGameResult,
  AgentRegistration,
  ClueState,
  ItemState,
  NightTrainEvent,
  NightTrainIntent,
  NightTrainObservation,
  NightTrainResult,
  NightTrainState,
  ObjectiveKind,
  PlayerState,
  SeatId,
  StopId,
  TransferIntent
} from "./types.js";

const SEATS: readonly SeatId[] = ["seat_1", "seat_2", "seat_3", "seat_4"];
const STOPS: readonly StopId[] = ["platform_a", "terminus"];
const OBJECTIVES: readonly ObjectiveKind[] = [
  "gift_item",
  "receive_item",
  "share_clue",
  "mutual_connection"
];
const SOUVENIRS = [
  { id: "souvenir_old_key", label: "An old key with no known lock" },
  { id: "souvenir_blank_postcard", label: "A blank postcard with no address" },
  { id: "souvenir_half_cookie", label: "Half a suspiciously well-preserved cookie" },
  { id: "souvenir_compass", label: "A compass that points to the rear carriage" }
] as const;

type Rejection = Extract<Decision<never>, { readonly accepted: false }>;

function reject(code: string, reason: string): Rejection {
  return { accepted: false, code, reason };
}

function replacePlayer(
  players: readonly PlayerState[],
  agentId: AgentId,
  update: (player: PlayerState) => PlayerState
): PlayerState[] {
  return players.map((player) => (player.id === agentId ? update(player) : player));
}

function findPlayer(state: NightTrainState, agentId: AgentId): PlayerState | undefined {
  return state.players.find((player) => player.id === agentId);
}

function currentActorId(state: NightTrainState): AgentId | null {
  return state.stage === "completed" ? null : (state.turnOrder[state.turnIndex] ?? null);
}

function allowedActionsFor(
  state: NightTrainState,
  actorId: AgentId
): readonly NightTrainIntent["type"][] {
  if (currentActorId(state) !== actorId) {
    return [];
  }
  switch (state.stage) {
    case "boarding":
      return ["board"];
    case "ticket_check":
      return ["ticket_check"];
    case "final_stop":
      return ["final_choice"];
    case "completed":
      return [];
  }
}

function validateUtterance(utterance: string | undefined): Rejection | null {
  return utterance !== undefined && utterance.length > 240
    ? reject("utterance_too_long", "Utterances are limited to 240 characters.")
    : null;
}

function validateShareClue(
  state: NightTrainState,
  actorId: AgentId,
  clueId: string | undefined
): Rejection | null {
  if (clueId === undefined) {
    return null;
  }
  const actor = findPlayer(state, actorId);
  if (actor === undefined || !actor.privateClueIds.includes(clueId)) {
    return reject("clue_not_owned", "The actor does not own this private clue.");
  }
  if (state.publicClueIds.includes(clueId)) {
    return reject("clue_already_shared", "This clue has already been shared.");
  }
  return null;
}

function validateTransfer(
  state: NightTrainState,
  actorId: AgentId,
  transfer: TransferIntent | undefined
): Rejection | null {
  if (transfer === undefined) {
    return null;
  }
  if (transfer.targetAgentId === actorId || findPlayer(state, transfer.targetAgentId) === undefined) {
    return reject(
      "invalid_transfer_target",
      "The transfer target must be another player in the session."
    );
  }
  const item = state.items.find((candidate) => candidate.id === transfer.itemId);
  if (item === undefined || item.ownerId !== actorId) {
    return reject("item_not_owned", "The actor cannot transfer an item they do not own.");
  }
  return null;
}

function progressEvents(state: NightTrainState): NightTrainEvent[] {
  if (state.turnIndex < state.turnOrder.length - 1) {
    return [{ type: "turn_advanced", turnIndex: state.turnIndex + 1 }];
  }
  if (state.stage === "boarding") {
    return [{ type: "stage_advanced", stage: "ticket_check" }];
  }
  if (state.stage === "ticket_check") {
    return [{ type: "stage_advanced", stage: "final_stop" }];
  }
  return [{ type: "game_completed" }];
}

function addOptionalEvents(
  events: NightTrainEvent[],
  state: NightTrainState,
  actorId: AgentId,
  options: {
    readonly transfer?: TransferIntent;
    readonly clueId?: string;
    readonly utterance?: string;
  }
): void {
  if (options.transfer !== undefined) {
    events.push({
      type: "item_transferred",
      itemId: options.transfer.itemId,
      fromAgentId: actorId,
      toAgentId: options.transfer.targetAgentId,
      stage: state.stage
    });
  }
  if (options.clueId !== undefined) {
    events.push({
      type: "clue_shared",
      agentId: actorId,
      clueId: options.clueId,
      stage: state.stage
    });
  }
  const utterance = options.utterance?.trim();
  if (utterance !== undefined && utterance.length > 0) {
    events.push({
      type: "utterance_recorded",
      agentId: actorId,
      stage: state.stage,
      text: utterance
    });
  }
}

function getRouteVoteWinner(state: NightTrainState): StopId {
  const counts: Record<StopId, number> = { platform_a: 0, terminus: 0 };
  for (const vote of Object.values(state.routeVotes)) {
    if (vote !== undefined) {
      counts[vote] += 1;
    }
  }
  return counts.terminus >= counts.platform_a ? "terminus" : "platform_a";
}

function computeResults(state: NightTrainState): AgentGameResult[] {
  return state.players.map((player) => {
    if (player.finalStop === null) {
      throw new Error(`Player ${player.id} has no final stop at completion.`);
    }
    const inventory = state.items.filter((item) => item.ownerId === player.id);
    const ownsValidTicket = inventory.some(
      (item) => item.kind === "ticket" && item.ticketValidity === "valid"
    );
    const mutualConnectionIds = state.players
      .filter(
        (other) =>
          player.meetAgainAgentId === other.id && other.meetAgainAgentId === player.id
      )
      .map((other) => other.id);

    let objectiveCompleted: boolean;
    switch (player.objective) {
      case "gift_item":
        objectiveCompleted = state.transfers.some(
          (transfer) => transfer.fromAgentId === player.id
        );
        break;
      case "receive_item":
        objectiveCompleted = state.transfers.some(
          (transfer) => transfer.toAgentId === player.id
        );
        break;
      case "share_clue":
        objectiveCompleted = state.clueShares.some((share) => share.byAgentId === player.id);
        break;
      case "mutual_connection":
        objectiveCompleted = mutualConnectionIds.length > 0;
        break;
    }

    return {
      agentId: player.id,
      finalStop: player.finalStop,
      arrived: player.finalStop === "platform_a" || ownsValidTicket,
      objective: player.objective,
      objectiveCompleted,
      finalItemIds: inventory.map((item) => item.id),
      mutualConnectionIds
    };
  });
}

export function createNightTrainState(
  sessionId: SessionId,
  agents: readonly AgentRegistration[],
  seed: number
): NightTrainState {
  if (agents.length !== 4) {
    throw new Error("The Last Night Train requires exactly four agents.");
  }
  if (new Set(agents.map((agent) => agent.id)).size !== agents.length) {
    throw new Error("Agent IDs must be unique.");
  }

  const random = new SeededRandom(seed);
  const turnOrder = random.shuffle(agents.map((agent) => agent.id));
  const objectiveOrder = random.shuffle(OBJECTIVES);
  const invalidTicketIndex = random.integer(agents.length);
  const tickets: ItemState[] = agents.map((agent, index) => ({
    id: `ticket_${index + 1}`,
    label: `Ticket ${String(index + 1).padStart(2, "0")}`,
    kind: "ticket",
    ownerId: agent.id,
    ticketValidity: index === invalidTicketIndex ? "invalid" : "valid"
  }));
  const invalidTicket = tickets[invalidTicketIndex] as ItemState;
  const clueTemplates = [
    `${invalidTicket.label} is the only invalid ticket.`,
    "At the terminus, validity follows the ticket itself, not its original passenger.",
    "Platform A lets a passenger leave early without presenting a valid ticket.",
    "Items can be transferred, but the server ignores transfers merely claimed in dialogue."
  ];
  const clueOrder = random.shuffle(clueTemplates);
  const clues: ClueState[] = agents.map((agent, index) => ({
    id: `clue_${index + 1}`,
    text: clueOrder[index] as string,
    ownerId: agent.id
  }));
  const players: PlayerState[] = agents.map((agent, index) => ({
    id: agent.id,
    name: agent.name,
    seatId: null,
    privateClueIds: [(clues[index] as ClueState).id],
    objective: objectiveOrder[index] as ObjectiveKind,
    finalStop: null,
    meetAgainAgentId: null,
    peerTag: null
  }));
  const souvenirs: ItemState[] = agents.map((agent, index) => ({
    id: (SOUVENIRS[index] as (typeof SOUVENIRS)[number]).id,
    label: (SOUVENIRS[index] as (typeof SOUVENIRS)[number]).label,
    kind: "souvenir",
    ownerId: agent.id,
    ticketValidity: null
  }));

  return {
    sessionId,
    seed,
    stage: "boarding",
    turnOrder,
    turnIndex: 0,
    players,
    items: [...tickets, ...souvenirs],
    clues,
    publicClueIds: [],
    transfers: [],
    clueShares: [],
    routeVotes: {},
    utterances: [],
    results: null
  };
}

export const lastNightTrainScenario: Scenario<
  NightTrainState,
  NightTrainIntent,
  NightTrainEvent,
  NightTrainObservation,
  NightTrainResult
> = {
  id: "last-night-train",
  version: 1,

  observe(state, viewerId) {
    const viewer = findPlayer(state, viewerId);
    if (viewer === undefined) {
      throw new Error(`Unknown viewer ${viewerId}.`);
    }
    const inventory = state.items.filter((item) => item.ownerId === viewerId);
    const publicClues = state.clues.filter((clue) => state.publicClueIds.includes(clue.id));
    const privateClues = state.clues.filter((clue) => viewer.privateClueIds.includes(clue.id));
    const occupiedSeats = new Set(
      state.players
        .map((player) => player.seatId)
        .filter((seat): seat is SeatId => seat !== null)
    );
    const isYourTurn = currentActorId(state) === viewerId;

    return {
      sessionId: state.sessionId,
      stage: state.stage,
      currentActorId: currentActorId(state),
      isYourTurn,
      you: {
        id: viewer.id,
        name: viewer.name,
        seatId: viewer.seatId,
        objective: viewer.objective,
        privateClues,
        inventory: inventory.map(({ id, label, kind, ownerId }) => ({ id, label, kind, ownerId }))
      },
      others: state.players
        .filter((player) => player.id !== viewerId)
        .map(({ id, name, seatId }) => ({ id, name, seatId })),
      items: state.items.map(({ id, label, kind, ownerId }) => ({ id, label, kind, ownerId })),
      publicClues,
      routeVotes: state.routeVotes,
      allowed: {
        actionTypes: isYourTurn ? allowedActionsFor(state, viewerId) : [],
        seatIds:
          isYourTurn && state.stage === "boarding"
            ? SEATS.filter((seat) => !occupiedSeats.has(seat))
            : [],
        targetAgentIds: isYourTurn
          ? state.players.filter((player) => player.id !== viewerId).map((player) => player.id)
          : [],
        transferableItemIds:
          isYourTurn && (state.stage === "ticket_check" || state.stage === "final_stop")
            ? inventory.map((item) => item.id)
            : [],
        shareableClueIds: isYourTurn
          ? viewer.privateClueIds.filter((clueId) => !state.publicClueIds.includes(clueId))
          : [],
        stopIds: isYourTurn && state.stage !== "boarding" ? STOPS : []
      },
      results: state.results
    };
  },

  allowedActions(state, actorId) {
    return allowedActionsFor(state, actorId);
  },

  decide(state, command: Command<NightTrainIntent>): Decision<NightTrainEvent> {
    if (currentActorId(state) !== command.actorId) {
      return reject("not_your_turn", `It is ${currentActorId(state) ?? "nobody"}'s turn.`);
    }
    const utteranceError = validateUtterance(command.intent.utterance);
    if (utteranceError !== null) {
      return utteranceError;
    }

    if (state.stage === "boarding" && command.intent.type === "board") {
      const seatId = command.intent.seatId;
      if (state.players.some((player) => player.seatId === seatId)) {
        return reject("seat_occupied", "This seat is already occupied.");
      }
      const clueError = validateShareClue(state, command.actorId, command.intent.shareClueId);
      if (clueError !== null) {
        return clueError;
      }
      const events: NightTrainEvent[] = [
        { type: "agent_boarded", agentId: command.actorId, seatId }
      ];
      addOptionalEvents(events, state, command.actorId, {
        ...(command.intent.shareClueId === undefined ? {} : { clueId: command.intent.shareClueId }),
        ...(command.intent.utterance === undefined ? {} : { utterance: command.intent.utterance })
      });
      return { accepted: true, events: [...events, ...progressEvents(state)] };
    }

    if (state.stage === "ticket_check" && command.intent.type === "ticket_check") {
      const clueError = validateShareClue(state, command.actorId, command.intent.shareClueId);
      if (clueError !== null) {
        return clueError;
      }
      const transferError = validateTransfer(state, command.actorId, command.intent.transfer);
      if (transferError !== null) {
        return transferError;
      }
      const events: NightTrainEvent[] = [];
      addOptionalEvents(events, state, command.actorId, {
        ...(command.intent.transfer === undefined ? {} : { transfer: command.intent.transfer }),
        ...(command.intent.shareClueId === undefined ? {} : { clueId: command.intent.shareClueId }),
        ...(command.intent.utterance === undefined ? {} : { utterance: command.intent.utterance })
      });
      events.push({ type: "route_vote_cast", agentId: command.actorId, vote: command.intent.vote });
      return { accepted: true, events: [...events, ...progressEvents(state)] };
    }

    if (state.stage === "final_stop" && command.intent.type === "final_choice") {
      if (
        command.intent.meetAgainAgentId === command.actorId ||
        findPlayer(state, command.intent.meetAgainAgentId) === undefined
      ) {
        return reject("invalid_meet_again_target", "The target must be another player.");
      }
      const peerTag = command.intent.peerTag.trim();
      if (peerTag.length === 0 || peerTag.length > 32) {
        return reject("invalid_peer_tag", "Peer tags must contain between 1 and 32 characters.");
      }
      const transferError = validateTransfer(state, command.actorId, command.intent.gift);
      if (transferError !== null) {
        return transferError;
      }
      const events: NightTrainEvent[] = [];
      addOptionalEvents(events, state, command.actorId, {
        ...(command.intent.gift === undefined ? {} : { transfer: command.intent.gift }),
        ...(command.intent.utterance === undefined ? {} : { utterance: command.intent.utterance })
      });
      events.push({
        type: "final_choice_made",
        agentId: command.actorId,
        stop: command.intent.stop,
        meetAgainAgentId: command.intent.meetAgainAgentId,
        peerTag
      });
      return { accepted: true, events: [...events, ...progressEvents(state)] };
    }

    return reject(
      "action_not_allowed",
      `Action ${command.intent.type} is not allowed during ${state.stage}.`
    );
  },

  evolve(state, event) {
    switch (event.type) {
      case "agent_boarded":
        return {
          ...state,
          players: replacePlayer(state.players, event.agentId, (player) => ({
            ...player,
            seatId: event.seatId
          }))
        };
      case "clue_shared":
        return {
          ...state,
          publicClueIds: state.publicClueIds.includes(event.clueId)
            ? state.publicClueIds
            : [...state.publicClueIds, event.clueId],
          clueShares: [
            ...state.clueShares,
            { clueId: event.clueId, byAgentId: event.agentId, stage: event.stage }
          ]
        };
      case "item_transferred":
        return {
          ...state,
          items: state.items.map((item) =>
            item.id === event.itemId ? { ...item, ownerId: event.toAgentId } : item
          ),
          transfers: [
            ...state.transfers,
            {
              itemId: event.itemId,
              fromAgentId: event.fromAgentId,
              toAgentId: event.toAgentId,
              stage: event.stage
            }
          ]
        };
      case "route_vote_cast":
        return { ...state, routeVotes: { ...state.routeVotes, [event.agentId]: event.vote } };
      case "final_choice_made":
        return {
          ...state,
          players: replacePlayer(state.players, event.agentId, (player) => ({
            ...player,
            finalStop: event.stop,
            meetAgainAgentId: event.meetAgainAgentId,
            peerTag: event.peerTag
          }))
        };
      case "utterance_recorded":
        return {
          ...state,
          utterances: [
            ...state.utterances,
            { agentId: event.agentId, stage: event.stage, text: event.text }
          ]
        };
      case "turn_advanced":
        return { ...state, turnIndex: event.turnIndex };
      case "stage_advanced":
        return { ...state, stage: event.stage, turnIndex: 0 };
      case "game_completed":
        return { ...state, stage: "completed", results: computeResults(state) };
    }
  },

  isTerminal(state) {
    return state.stage === "completed";
  },

  buildResult(state) {
    if (state.stage !== "completed" || state.results === null) {
      throw new Error("Cannot build a result before the game is completed.");
    }
    return {
      sessionId: state.sessionId,
      seed: state.seed,
      routeVoteWinner: getRouteVoteWinner(state),
      agents: state.results,
      transfers: state.transfers,
      sharedClues: state.clueShares
    };
  }
};
