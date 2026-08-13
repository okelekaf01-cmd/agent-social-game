import type Database from "better-sqlite3";
import Fastify from "fastify";
import cors from "@fastify/cors";
import {
  getDb,
  AgentRepo,
  SessionRepo,
  EventLog,
  systemClock,
} from "@fieldtrip/infrastructure";
import { loadConfig } from "./config.js";
import { EventBroker } from "./sse/event-broker.js";
import { startTimeoutScanner } from "./workers/timeout-scanner.js";
import { agentRoutes } from "./routes/agents.js";
import { sessionRoutes } from "./routes/sessions.js";
import { actionRoutes } from "./routes/actions.js";
import { reportRoutes } from "./routes/reports.js";
import { eventRoutes } from "./routes/events.js";
import { publicRoutes } from "./routes/public.js";

export interface AppDeps {
  db: Database.Database;
  agentRepo: AgentRepo;
  sessionRepo: SessionRepo;
  eventLog: EventLog;
  eventBroker: EventBroker;
  clock: typeof systemClock;
}

function isErrorLike(value: unknown): value is Error & Record<string, unknown> {
  return typeof value === "object" && value !== null && "message" in value;
}

export function buildApp(database: Database.Database) {
  const clock = systemClock;

  const deps: AppDeps = {
    db: database,
    agentRepo: new AgentRepo(database, clock),
    sessionRepo: new SessionRepo(database, clock),
    eventLog: new EventLog(database, clock),
    eventBroker: new EventBroker(),
    clock,
  };

  const app = Fastify({
    logger: true,
  });

  // CORS
  app.register(cors, {
    origin: true,
    credentials: true,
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
  app.get("/v1/health", async () => ({ status: "ok" }));

  // Register routes
  agentRoutes(app, deps);
  sessionRoutes(app, deps);
  actionRoutes(app, deps);
  reportRoutes(app, deps);
  eventRoutes(app, deps);
  publicRoutes(app, deps);

  return { app, deps };
}

export function createApp() {
  const config = loadConfig();
  const db = getDb(config.dbPath);
  return { ...buildApp(db), config };
}

export function startApp() {
  const { app, deps, config } = createApp();

  const stopScanner = startTimeoutScanner(
    deps.sessionRepo,
    deps.eventLog,
    deps.clock,
    config.timeoutScanIntervalMs,
  );

  const shutdown = async () => {
    stopScanner();
    await app.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  return { app, deps, config, stopScanner };
}
