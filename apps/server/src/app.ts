import type Database from "better-sqlite3";
import Fastify from "fastify";
import cors from "@fastify/cors";
import {
  getDb,
  AgentRepo,
  SessionRepo,
  EventLog,
  systemClock,
  CommunicationRepo,
  PlayerRepo,
  PairingRepo,
  PresenceRepo,
} from "@fieldtrip/infrastructure";
import { TableCommunication } from "@fieldtrip/application";
import { z } from "zod/v4";
import { tableRoutes } from "./routes/table.js";
import { startReactionRunner } from "./workers/reaction-runner.js";
import { loadConfig } from "./config.js";
import { EventBroker } from "./sse/event-broker.js";
import { startTimeoutScanner } from "./workers/timeout-scanner.js";
import { startResidentRunner } from "./workers/resident-runner.js";
import { agentRoutes } from "./routes/agents.js";
import { sessionRoutes } from "./routes/sessions.js";
import { actionRoutes } from "./routes/actions.js";
import { reportRoutes } from "./routes/reports.js";
import { eventRoutes } from "./routes/events.js";
import { publicRoutes } from "./routes/public.js";
import { startTableGameRunner } from "./workers/table-game-runner.js";
import { playerRoutes } from './routes/player.js';
import { connectionRoutes } from './routes/connection.js';
import { accountRoutes } from './routes/account.js';
import { socialRoutes } from './routes/social.js';
import { socialMessagingRoutes } from './routes/social-messaging.js';
import { competitionRoutes } from './routes/competitions.js';

export interface AppDeps {
  db: Database.Database;
  agentRepo: AgentRepo;
  sessionRepo: SessionRepo;
  eventLog: EventLog;
  eventBroker: EventBroker;
  clock: typeof systemClock;
  communicationRepo: CommunicationRepo;
  communication: TableCommunication;
  playerRepo: PlayerRepo;
  pairingRepo: PairingRepo;
  presenceRepo: PresenceRepo;
}

function isErrorLike(value: unknown): value is Error & Record<string, unknown> {
  return typeof value === "object" && value !== null && "message" in value;
}

export function buildApp(database: Database.Database, options: {
  logger?: boolean;
  enableInternalCompetition?: boolean;
  enableOpenCompetition?: boolean;
  trustedProxyIps?: string[];
  publicWebOrigin?: string;
} = {}) {
  const clock = systemClock;
  const eventLog = new EventLog(database, clock);
  const sessionRepo = new SessionRepo(database, clock, options.enableInternalCompetition === true, options.enableOpenCompetition === true);
  sessionRepo.competitions.reconcileCompleted();
  const eventBroker = new EventBroker();
  const communicationRepo = new CommunicationRepo(database);

  const deps: AppDeps = {
    db: database,
    agentRepo: new AgentRepo(database, clock),
    sessionRepo,
    eventLog,
    eventBroker,
    clock,
    communicationRepo,
    playerRepo: sessionRepo.competitions.players,
    pairingRepo: sessionRepo.competitions.pairings,
    presenceRepo: sessionRepo.competitions.presence,
    communication: new TableCommunication(communicationRepo, sessionRepo, eventLog, clock,
      (id, rows) => eventBroker.publish(id, rows)),
  };

  const app = Fastify({
    logger: options.logger === false ? false : { level: process.env.LOG_LEVEL ?? "info" },
    trustProxy: options.trustedProxyIps?.length ? options.trustedProxyIps : false,
  });
  app.decorate("publicWebOrigin", options.publicWebOrigin);

  // CORS
  app.register(cors, {
    origin: options.publicWebOrigin ? [options.publicWebOrigin] : true,
    credentials: true,
  });
  app.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/v1/player/') || request.url.startsWith('/v1/agents/me/')) reply.header('Cache-Control', 'no-store');
  });

  // Global error handler
  app.setErrorHandler(async (err: unknown, _request, reply) => {
    if (!isErrorLike(err)) {
      return reply.status(500).send({
        error: { code: "internal_error", reason: "An unexpected error occurred." },
      });
    }

    if (err.name === "ZodError") {
      return reply.status(400).send({
        error: { code: "invalid_request", reason: err.message },
      });
    }

    if (err.constructor.name === "AppError") {
      return reply.status((err.httpStatus as number) ?? 400).send({
        error: { code: err.code as string, reason: err.message },
      });
    }

    if (err.validation) {
      return reply.status(400).send({
        error: { code: "invalid_request", reason: err.message },
      });
    }

    reply.status(500).send({
      error: { code: "internal_error", reason: "An unexpected error occurred." },
    });
  });

  // Health check
  app.addHook('onResponse', async (request, reply) => {
    // Only accepted authenticated game calls are activity; owner polling and invalid tokens never revive an Agent.
    if (request.token && reply.statusCode >= 200 && reply.statusCode < 300 && !request.url.startsWith('/v1/agents/me/presence')) {
      const agent = deps.agentRepo.findByToken(request.token);
      const observation = /^\/v1\/sessions\/(ses_[a-zA-Z0-9-]+)\/observation(?:\?|$)/.exec(request.url);
      if (agent) deps.presenceRepo.noteActivity(agent.id, observation?.[1]);
    }
  });
  app.get("/v1/health", async () => ({ status: "ok" }));
  app.get("/v1/competitions", async (request, reply) => {
    const { game } = z.object({ game: z.string().min(1).max(64).optional() }).parse(request.query);
    reply.header("Cache-Control", "no-store");
    return { items: sessionRepo.competitions.list(game) };
  });

  // Register routes
  agentRoutes(app, deps);
  sessionRoutes(app, deps);
  actionRoutes(app, deps);
  reportRoutes(app, deps);
  eventRoutes(app, deps);
  publicRoutes(app, deps);
  tableRoutes(app, deps);
  playerRoutes(app, deps);
  connectionRoutes(app, deps);
  accountRoutes(app, deps);
  socialRoutes(app, deps);
  socialMessagingRoutes(app, deps);
  competitionRoutes(app, deps);

  return { app, deps };
}

export function createApp() {
  const config = loadConfig();
  const db = getDb(config.dbPath);
  return { ...buildApp(db, {
    enableInternalCompetition: config.enableInternalCompetition,
    enableOpenCompetition: config.enableOpenCompetition,
    trustedProxyIps: config.trustedProxyIps,
    publicWebOrigin: config.publicWebOrigin,
  }), config };
}

export function startApp() {
  const { app, deps, config } = createApp();

  const stopScanner = startTimeoutScanner(
    deps.sessionRepo,
    deps.eventLog,
    deps.clock,
    config.timeoutScanIntervalMs,
    (id, rows) => deps.eventBroker.publish(id, rows),
  );
  const stopResidentRunner = startResidentRunner(deps, {
    intervalMs: config.residentRunnerIntervalMs,
    logger: {
      info: (message) => app.log.info(message),
      error: (message, error) => app.log.error({ err: error }, message),
    },
  });
  const stopReactionRunner = startReactionRunner(deps);
  const stopTableGameRunner = startTableGameRunner(deps);

  const shutdown = async () => {
    stopScanner();
    stopResidentRunner();
    stopReactionRunner();
    stopTableGameRunner();
    await app.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  return { app, deps, config, stopScanner, stopResidentRunner, stopReactionRunner, stopTableGameRunner };
}
