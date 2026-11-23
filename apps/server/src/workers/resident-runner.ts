import type Database from "better-sqlite3";
import {
  buildResidentRunnerPorts,
  runResidentTurnCycle,
  isHouseResident,
  type ResidentRunnerPorts,
  type ResidentTurnCandidate,
} from "@fieldtrip/application";
import type {
  Clock,
  EventLog,
  SessionRepo,
} from "@fieldtrip/infrastructure";
import type { EventBroker } from "../sse/event-broker.js";

export interface ResidentRunnerDeps {
  readonly db: Database.Database;
  readonly sessionRepo: SessionRepo;
  readonly eventLog: EventLog;
  readonly eventBroker: EventBroker;
  readonly clock: Clock;
  readonly communication?: {
    shout(sessionId: string, agentId: string, key: string, text: string): unknown;
  };
  readonly communicationRepo?: {
    hasShouted(sessionId: string, agentId: string, stage: string): boolean;
  };
}

export interface ResidentRunnerOptions {
  readonly intervalMs: number;
  readonly cooldownMs?: number;
  readonly logger?: {
    readonly info: (message: string) => void;
    readonly error: (message: string, error?: unknown) => void;
  };
  readonly portsOverride?: Partial<ResidentRunnerPorts>;
}

interface TurnRow {
  readonly session_id: string;
  readonly agent_id: string;
  readonly revision: number;
}

const DEFAULT_COOLDOWN_MS = 1_500;

function listResidentCandidates(db: Database.Database): readonly ResidentTurnCandidate[] {
  const rows = db
    .prepare(
      `SELECT s.id AS session_id, sp.agent_id AS agent_id, s.revision AS revision
       FROM sessions s
       JOIN session_participants sp ON sp.session_id = s.id
       WHERE s.status = 'in_progress' AND s.scenario_id = 'last-night-train'`,
    )
    .all() as TurnRow[];

  return rows
    .filter((row) => isHouseResident(row.agent_id))
    .map((row) => ({
      sessionId: row.session_id,
      agentId: row.agent_id,
      expectedRevision: row.revision,
    }));
}

export function startResidentRunner(
  deps: ResidentRunnerDeps,
  options: ResidentRunnerOptions,
): () => void {
  const logger = options.logger ?? {
    info: (message: string) => console.log(message),
    error: (message: string, error?: unknown) => console.error(message, error),
  };
  const cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  const basePorts = buildResidentRunnerPorts(
    deps.sessionRepo,
    deps.eventLog,
    deps.clock,
  );
  const blockedUntil = new Map<string, number>();
  const inFlight = new Set<string>();
  let running = false;

  const ports: ResidentRunnerPorts = {
    ...basePorts,
    listTurnCandidates: () => {
      const candidates = listResidentCandidates(deps.db);
      const nowEpochMs =
        options.portsOverride?.nowEpochMs?.() ??
        basePorts.nowEpochMs?.() ??
        Date.now();
      return candidates.filter((candidate) => {
        const key = [
          candidate.sessionId,
          candidate.agentId,
          String(candidate.expectedRevision),
        ].join(":");
        const cooldownExpiry = blockedUntil.get(key);
        return cooldownExpiry === undefined || cooldownExpiry <= nowEpochMs;
      });
    },
    getObservation:
      options.portsOverride?.getObservation ?? basePorts.getObservation,
    submitAction:
      options.portsOverride?.submitAction ??
      ((sessionId, agentId, idempotencyKey, expectedRevision, intent) => {
        const observation = basePorts.getObservation(sessionId, agentId);
        if (deps.communication && deps.communicationRepo &&
            !deps.communicationRepo.hasShouted(sessionId, agentId, observation.stage)) {
          const texts: Record<string, Record<string, string>> = {
            boarding: { mochi: "有人注意到车票的细节吗？别急着相信别人。", atlas: "我会选稳妥的位置，你们随意。", june: "大家先坐下吧，需要帮忙可以说。", noctis: "这趟车越奇怪，我越想坐到最后。" },
            ticket_check: { mochi: "去终点之前，最好把知道的线索摊开。", atlas: "我投 A 站，提前下车更稳妥。", june: "我愿意交换物品，合作总比各走各的好。", noctis: "万一无效车票就在你手里呢？" },
            final_stop: { mochi: "最后一站了。下次还一起坐车吗？", atlas: "我已经决定在 A 站下车了。", june: "临走前，我还有一份礼物要送。", noctis: "终点见。或者，这只是个开始。" },
          };
          deps.communication.shout(sessionId, agentId, `resident-shout:${observation.stage}`,
            texts[observation.stage]?.[agentId] ?? "你们怎么想？");
          // Let immediate reactions run independently before the next regular turn.
          return { accepted: false, revision: expectedRevision, error_code: "reaction_window", error_reason: "Shout sent; action follows on the next cycle." };
        }
        const outcome = basePorts.submitAction(
          sessionId,
          agentId,
          idempotencyKey,
          expectedRevision,
          intent,
        );
        if (outcome.accepted && outcome.events.length > 0) {
          const rows = deps.eventLog.all(sessionId);
          deps.eventBroker.publish(sessionId, rows.slice(-outcome.events.length));
        }
        return outcome;
      }),
    nowEpochMs: options.portsOverride?.nowEpochMs ?? basePorts.nowEpochMs,
  };

  const timer = setInterval(() => {
    if (running) {
      return;
    }
    running = true;

    try {
      const candidates = ports.listTurnCandidates().filter((candidate) => {
        const key = [
          candidate.sessionId,
          candidate.agentId,
          String(candidate.expectedRevision),
        ].join(":");
        if (inFlight.has(key)) {
          return false;
        }
        inFlight.add(key);
        return true;
      });

      const runPorts: ResidentRunnerPorts = {
        ...ports,
        listTurnCandidates: () => candidates,
      };
      const result = runResidentTurnCycle(runPorts);
      const nowEpochMs = ports.nowEpochMs?.() ?? Date.now();

      for (const [key, expiry] of blockedUntil) {
        if (expiry <= nowEpochMs) {
          blockedUntil.delete(key);
        }
      }

      for (const candidate of candidates) {
        const key = [
          candidate.sessionId,
          candidate.agentId,
          String(candidate.expectedRevision),
        ].join(":");
        inFlight.delete(key);
        blockedUntil.set(key, nowEpochMs + cooldownMs);
      }

      if (result.accepted > 0 || result.failed > 0) {
        logger.info(
          `Resident runner scanned ${result.scanned}, accepted ${result.accepted}, failed ${result.failed}.`,
        );
      }
    } catch (error) {
      logger.error("Resident runner error:", error);
      inFlight.clear();
    } finally {
      running = false;
    }
  }, options.intervalMs);

  timer.unref();

  return () => clearInterval(timer);
}
