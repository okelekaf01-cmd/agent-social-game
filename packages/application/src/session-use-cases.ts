import { randomBytes, randomUUID } from "node:crypto";
import {
  createKernelState,
  type KernelState,
} from "@fieldtrip/game-kernel";
import {
  createNightTrainState,
  lastNightTrainScenario,
  type AgentRegistration,
  type NightTrainState,
} from "@fieldtrip/last-night-train";
import {
  computeDeadlineISO,
  newSessionId,
  type SessionRepo,
  type AgentRepo,
  type Clock,
} from "@fieldtrip/infrastructure";
import { ErrorCode } from "@fieldtrip/protocol";
import { AppError } from "./app-error.js";
import { DEFAULT_AGENTS } from "@fieldtrip/testkit";
import { HOUSE_PLAYERS, isTableGame } from "../../scenarios/table-games/src/index.js";
import { createTableGame, loadTableGame, replaceGameSeat } from "./table-game-use-cases.js";
import { freezeCompetitionStart, rejectCompetitionFill, rejectPracticeWhileCompeting, requireCompetitionJoin, requireCompetitionRoom } from "./competition-policy.js";

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RESERVED_SEAT_NAME = "Guest Seat";

function makeRoomCode(): string {
  const bytes = randomBytes(4);
  return Array.from(bytes, (value) => ROOM_CODE_ALPHABET[value % ROOM_CODE_ALPHABET.length]).join("");
}

function allocateRoomCode(repo: SessionRepo): string {
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const candidate = makeRoomCode();
    if (!repo.roomCodeExists(candidate)) {
      return candidate;
    }
  }
  throw new AppError(ErrorCode.INTERNAL_ERROR, "Failed to allocate a unique room code.", 500);
}

function ensureHouseAgents(agentRepo: AgentRepo): void {
  for (const agent of DEFAULT_AGENTS) {
    if (!agentRepo.findById(agent.id)) {
      agentRepo.insert(agent.id, agent.name, { traits: [] }, `house_${agent.id}`);
    }
  }
}

function buildRoster(
  sessionId: string,
  hostAgentId: string | undefined,
  hostAgentName: string | undefined,
  reserveUserSeat: boolean,
): AgentRegistration[] {
  const residentAgents = DEFAULT_AGENTS.slice(0, 3).map((agent) => ({
    id: agent.id,
    name: agent.name,
  }));
  if (hostAgentId === undefined) {
    if (reserveUserSeat) {
      return [
        { id: `reserved_${sessionId}`, name: RESERVED_SEAT_NAME },
        ...residentAgents,
      ];
    }
    return DEFAULT_AGENTS.map((agent) => ({ id: agent.id, name: agent.name }));
  }
  return [
    { id: hostAgentId, name: hostAgentName ?? hostAgentId },
    ...residentAgents,
  ];
}

function replaceAgentInState(
  state: KernelState<NightTrainState>,
  fromAgentId: string,
  toAgentId: string,
  toAgentName: string,
): KernelState<NightTrainState> {
  return {
    ...state,
    scenario: {
      ...state.scenario,
      turnOrder: state.scenario.turnOrder.map((agentId) =>
        agentId === fromAgentId ? toAgentId : agentId,
      ),
      players: state.scenario.players.map((player) =>
        player.id === fromAgentId
          ? { ...player, id: toAgentId, name: toAgentName }
          : player,
      ),
      items: state.scenario.items.map((item) =>
        item.ownerId === fromAgentId ? { ...item, ownerId: toAgentId } : item,
      ),
      clues: state.scenario.clues.map((clue) =>
        clue.ownerId === fromAgentId ? { ...clue, ownerId: toAgentId } : clue,
      ),
      transfers: state.scenario.transfers.map((transfer) => ({
        ...transfer,
        fromAgentId: transfer.fromAgentId === fromAgentId ? toAgentId : transfer.fromAgentId,
        toAgentId: transfer.toAgentId === fromAgentId ? toAgentId : transfer.toAgentId,
      })),
      clueShares: state.scenario.clueShares.map((share) => ({
        ...share,
        byAgentId: share.byAgentId === fromAgentId ? toAgentId : share.byAgentId,
      })),
      routeVotes: Object.fromEntries(
        Object.entries(state.scenario.routeVotes).map(([agentId, vote]) => [
          agentId === fromAgentId ? toAgentId : agentId,
          vote,
        ]),
      ),
      utterances: state.scenario.utterances.map((utterance) =>
        utterance.agentId === fromAgentId ? { ...utterance, agentId: toAgentId } : utterance,
      ),
      results: state.scenario.results?.map((result) => ({
        ...result,
        agentId: result.agentId === fromAgentId ? toAgentId : result.agentId,
        mutualConnectionIds: result.mutualConnectionIds.map((agentId) =>
          agentId === fromAgentId ? toAgentId : agentId,
        ),
      })) ?? null,
    },
  };
}

function createSummary(repo: SessionRepo, row: NonNullable<ReturnType<SessionRepo["findById"]>>) {
  const participants = repo.getParticipants(row.id).map((participant) => ({
    agent_id: participant.agent_id,
    seat_index: participant.seat_index,
    role: participant.role,
  }));
  const openSeatCount = participants.filter((participant) => participant.role === "reserved").length;
  return {
    session_id: row.id,
    room_code: row.room_code,
    scenario: row.scenario_id,
    visibility: row.visibility,
    status: row.status,
    revision: row.revision,
    participant_count: participants.length - openSeatCount,
    open_seat_count: openSeatCount,
    seat_capacity: row.seat_capacity,
    host_agent_id: row.host_agent_id,
    created_at: row.created_at,
    completed_at: row.completed_at,
    participants,
  };
}

export function createSession(
  repo: SessionRepo,
  agentRepo: AgentRepo,
  clock: Clock,
  scene: string,
  visibility: "private" | "link" | "public",
  hostAgentId?: string,
  reserveUserSeat = false,
  reserveAgentSeats?: number,
  competitionId?: string,
  ownerId?: string,
) {
  if (reserveUserSeat && reserveAgentSeats !== undefined) {
    throw new AppError(ErrorCode.INVALID_REQUEST, "reserve_user_seat and reserve_agent_seats cannot be used together.");
  }
  if (!isTableGame(scene) && reserveAgentSeats !== undefined && reserveAgentSeats !== 0) {
    throw new AppError(ErrorCode.INVALID_REQUEST, "Additional external Agent seats require a poker or werewolf table.");
  }
  if (isTableGame(scene)) return createTableGame(repo, agentRepo, clock, scene, visibility, hostAgentId, reserveUserSeat, reserveAgentSeats, competitionId, ownerId);
  if (competitionId !== undefined) throw new AppError(ErrorCode.INVALID_REQUEST, "This game does not support competitions.");
  if (scene !== "last-night-train") {
    throw new AppError(
      ErrorCode.INVALID_REQUEST,
      `Unknown scene: ${scene}. Only "last-night-train" is available.`,
    );
  }
  rejectPracticeWhileCompeting(repo, hostAgentId);
  if (hostAgentId !== undefined && reserveUserSeat) {
    throw new AppError(
      ErrorCode.INVALID_REQUEST,
      "host_agent_id and reserve_user_seat cannot be used together.",
    );
  }
  if (hostAgentId !== undefined && !agentRepo.findById(hostAgentId)) {
    throw new AppError(
      ErrorCode.AGENT_NOT_FOUND,
      `Agent ${hostAgentId} not found.`,
      404,
    );
  }

  const sessionId = newSessionId();
  const roomCode = allocateRoomCode(repo);
  const hostToken = `host_${randomUUID()}`;
  const seed = Math.floor(Math.random() * 2_147_483_647);
  ensureHouseAgents(agentRepo);
  const hostAgentName = hostAgentId === undefined
    ? undefined
    : (agentRepo.findById(hostAgentId)?.display_name ?? hostAgentId);

  const agents: AgentRegistration[] = buildRoster(
    sessionId,
    hostAgentId,
    hostAgentName,
    reserveUserSeat,
  );

  const gameState = createNightTrainState(sessionId, agents, seed);
  const kernelState = createKernelState(gameState);
  const deadline = computeDeadlineISO(clock, 12); // 12 rounds * 60s

  const row = repo.create(
    sessionId,
    roomCode,
    scene,
    visibility,
    4,
    hostAgentId ?? null,
    hostToken,
    kernelState,
    deadline,
  );

  agents.forEach((agent, index) => {
    const isHost = hostAgentId !== undefined && agent.id === hostAgentId;
    const isReserved = reserveUserSeat && hostAgentId === undefined && index === 0;
    repo.addParticipant(
      sessionId,
      agent.id,
      index,
      isReserved ? "reserved" : isHost ? "player" : "resident",
    );
  });

  return {
    ...createSummary(repo, row),
    host_token: hostToken,
  };
}

export function startSession(
  repo: SessionRepo,
  agentRepo: AgentRepo,
  sessionId: string,
  hostToken?: string,
  autofillMissing = false,
  authorizedHostAgentId?: string,
  authorizedOwnerId?: string,
) {
  return repo.transaction(() => {
    const row = repo.findById(sessionId);
    if (!row) {
      throw new AppError(ErrorCode.SESSION_NOT_FOUND, `Session ${sessionId} not found.`, 404);
    }
    if (row.status !== "waiting") {
      throw new AppError(
        ErrorCode.INVALID_REQUEST,
        `Session is ${row.status}, cannot start.`, row.competition_id ? 409 : 400,
      );
    }
    if (row.competition_id) {
      if (autofillMissing) rejectCompetitionFill(repo, row);
      freezeCompetitionStart(repo, row, loadTableGame(repo, sessionId).scenario, authorizedOwnerId);
      repo.updateStatus(sessionId, "in_progress");
      repo.resetTurnDeadline(sessionId);
      return;
    }
    // Caller must authenticate the owner before passing its actual bound Agent identity.
    const ownerAuthorized = authorizedHostAgentId !== undefined && authorizedHostAgentId === row.host_agent_id && repo.isParticipant(sessionId, authorizedHostAgentId);
    if (!hostToken && !ownerAuthorized && !repo.canStartWithoutHostToken(sessionId)) {
      throw new AppError(
        ErrorCode.HOST_TOKEN_REQUIRED,
        "Starting this room requires the session host token.",
        401,
      );
    }
    if (hostToken && !repo.assertHostToken(sessionId, hostToken)) {
      throw new AppError(ErrorCode.INVALID_HOST_TOKEN, "Invalid session host token.", 403);
    }
    const currentParticipants = repo.getParticipants(sessionId);
    const hasMissingSeats = currentParticipants.some((participant) => participant.role === "reserved");
    if (hasMissingSeats) {
      if (!autofillMissing) {
        throw new AppError(
          ErrorCode.SESSION_NOT_READY,
          "Room is not full yet. Join a user agent or enable autofill_missing.",
        );
      }
      fillMissingSeats(repo, agentRepo, sessionId);
    }
    repo.updateStatus(sessionId, "in_progress");
    if (isTableGame(row.scenario_id)) repo.resetTurnDeadline(sessionId);
  });
}

export function fillMissingSeats(
  repo: SessionRepo,
  agentRepo: AgentRepo,
  sessionId: string,
) {
  let row = repo.findById(sessionId);
  if (!row) {
    throw new AppError(ErrorCode.SESSION_NOT_FOUND, `Session ${sessionId} not found.`, 404);
  }
  rejectCompetitionFill(repo, row);
  if (row.status !== "waiting") {
    throw new AppError(
      ErrorCode.INVALID_REQUEST,
      `Session is ${row.status}, cannot fill seats.`,
    );
  }
  ensureHouseAgents(agentRepo);
  for (const agent of isTableGame(row.scenario_id) ? HOUSE_PLAYERS : DEFAULT_AGENTS) {
    if (repo.isParticipant(sessionId, agent.id)) {
      continue;
    }
    const reservedSeat = repo.getParticipants(sessionId).find((participant) => participant.role === "reserved");
    if (reservedSeat) {
      if (isTableGame(row.scenario_id)) {
        replaceGameSeat(repo, sessionId, reservedSeat.agent_id, agent.id, agent.name, "resident");
        continue;
      }
      const kernelState = getSessionState(repo, sessionId);
      const nextState = replaceAgentInState(kernelState, reservedSeat.agent_id, agent.id, agent.name);
      const replaced = repo.replaceWaitingParticipantAndState(
        sessionId,
        reservedSeat.agent_id,
        agent.id,
        "resident",
        row.revision,
        nextState,
      );
      if (!replaced) {
        throw new AppError(
          ErrorCode.REVISION_CONFLICT,
          "Room state changed while filling reserved seats. Retry fill.",
          409,
        );
      }
      row = repo.findById(sessionId)!;
      continue;
    }
    break;
  }
}

export function joinSessionByRoomCode(
  repo: SessionRepo,
  agentRepo: AgentRepo,
  roomCode: string,
  agentId: string,
  ownerId?: string,
) {
  return repo.transaction(() => {
    const row = repo.findByRoomCode(roomCode);
    if (!row) {
      throw new AppError(ErrorCode.ROOM_NOT_FOUND, `Room ${roomCode} not found.`, 404);
    }
    requireCompetitionJoin(repo, row, agentId, ownerId);
    if (row.status !== "waiting") {
      throw new AppError(
        ErrorCode.INVALID_REQUEST,
        `Room ${roomCode} is ${row.status}, cannot join now.`,
      );
    }
    if (!agentRepo.findById(agentId)) {
      throw new AppError(ErrorCode.AGENT_NOT_FOUND, `Agent ${agentId} not found.`, 404);
    }
    if (repo.isParticipant(row.id, agentId)) {
      throw new AppError(
        ErrorCode.AGENT_ALREADY_JOINED,
        `Agent ${agentId} is already seated in this room.`,
      );
    }
    const reservedSeat = repo.getParticipants(row.id).find((participant) => participant.role === "reserved");
    if (!reservedSeat) {
      throw new AppError(ErrorCode.SESSION_FULL, `Room ${roomCode} has no open seats.`);
    }
    const agent = agentRepo.findById(agentId)!;
    if (isTableGame(row.scenario_id)) {
      replaceGameSeat(repo, row.id, reservedSeat.agent_id, agentId, agent.display_name, "player", row.host_agent_id === null);
      return { session_id: row.id, room_code: row.room_code, agent_id: agentId, seat_index: reservedSeat.seat_index, status: row.status };
    }
    const kernelState = getSessionState(repo, row.id);
    const nextState = replaceAgentInState(
      kernelState,
      reservedSeat.agent_id,
      agentId,
      agent.display_name,
    );
    const replaced = repo.replaceWaitingParticipantAndState(
      row.id,
      reservedSeat.agent_id,
      agentId,
      "player",
      row.revision,
      nextState,
      row.host_agent_id === null,
    );
    if (!replaced) {
      throw new AppError(
        ErrorCode.REVISION_CONFLICT,
        "Room state changed while reserving the seat. Retry join.",
        409,
      );
    }
    return {
      session_id: row.id,
      room_code: row.room_code,
      agent_id: agentId,
      seat_index: reservedSeat.seat_index,
      status: row.status,
    };
  });
}

export function getSessionSummary(
  repo: SessionRepo,
  sessionId: string,
) {
  const row = repo.findById(sessionId);
  if (!row) {
    throw new AppError(ErrorCode.SESSION_NOT_FOUND, `Session ${sessionId} not found.`, 404);
  }
  requireCompetitionRoom(repo, row);
  return createSummary(repo, row);
}

export function getSessionSummaryByRoomCode(
  repo: SessionRepo,
  roomCode: string,
) {
  const row = repo.findByRoomCode(roomCode);
  if (!row) {
    throw new AppError(ErrorCode.ROOM_NOT_FOUND, `Room ${roomCode} not found.`, 404);
  }
  requireCompetitionRoom(repo, row);
  return createSummary(repo, row);
}

export function getSessionState(
  repo: SessionRepo,
  sessionId: string,
): KernelState<NightTrainState> {
  const row = repo.findById(sessionId);
  if (!row) {
    throw new AppError(ErrorCode.SESSION_NOT_FOUND, `Session ${sessionId} not found.`, 404);
  }
  return JSON.parse(row.state_json) as KernelState<NightTrainState>;
}

export function getObservation(
  repo: SessionRepo,
  sessionId: string,
  agentId: string,
) {
  const row = repo.findById(sessionId);
  if (!row) {
    throw new AppError(ErrorCode.SESSION_NOT_FOUND, `Session ${sessionId} not found.`, 404);
  }
  if (!repo.isParticipant(sessionId, agentId)) {
    throw new AppError(ErrorCode.UNAUTHORIZED, "Agent is not a participant.", 401);
  }

  const kernelState = JSON.parse(row.state_json) as KernelState<NightTrainState>;
  return { ...lastNightTrainScenario.observe(kernelState.scenario, agentId), revision: row.revision };
}

export function listPublicSessions(
  repo: SessionRepo,
  limit: number,
) {
  const rows = repo.listPublic(limit);
  return rows.map((row) => ({
    session_id: row.id,
    room_code: row.room_code,
    scene: row.scenario_id,
    status: row.status,
    participant_count: repo.getParticipants(row.id).length,
    created_at: row.created_at,
    completed_at: row.completed_at,
  }));
}
