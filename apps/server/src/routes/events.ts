import { canConverse } from '../../../../packages/application/src/postgame.js';
import type { FastifyInstance } from "fastify";
import type { ServerResponse } from "node:http";
import { eventsQuerySchema, ErrorCode } from "@fieldtrip/protocol";
import type { AppDeps } from "../app.js";
import { authorizeSpectator } from "../middleware/spectator.js";
import { extractToken } from "../middleware/auth.js";
import type { EventRow } from "@fieldtrip/infrastructure";
import { isTableGame } from "../../../../packages/scenarios/table-games/src/index.js";

export function eventRoutes(app: FastifyInstance, deps: AppDeps): void {
  const streams = new Set<ServerResponse>();
  app.addHook("preClose", async () => {
    for (const stream of streams) stream.end();
  });
  // GET /v1/sessions/:id/events — SSE event stream
  app.get("/v1/sessions/:id/events", async (request, reply) => {
    const { id: sessionId } = request.params as { id: string };
    authorizeSpectator(deps, sessionId, request);
    const query = eventsQuerySchema.parse(request.query ?? {});

    // Verify session exists
    const session = deps.sessionRepo.findById(sessionId);
    if (!session) {
      return reply.status(404).send({
        error: {
          code: ErrorCode.SESSION_NOT_FOUND,
          reason: `Session ${sessionId} not found.`,
        },
      });
    }

    const reconnectCursor = Number(request.headers["last-event-id"] ?? -1);
    const afterCursor = Math.max(query.after ?? -1, Number.isInteger(reconnectCursor) ? reconnectCursor : -1);

    // Send historical events first
    const publicCompetitionReplay = !!session.competition_id && session.visibility === "public";
    const visible = (event: EventRow) => !publicCompetitionReplay || event.type !== "rematch_created";
    const historical = deps.eventLog.queryAfter(sessionId, afterCursor).filter(visible);
    const serialize = (event: EventRow) => {
      if (!isTableGame(session.scenario_id) || event.type !== "command_committed") return JSON.stringify(event);
      // Older local frames may contain runner keys with the private night actor's ID.
      const payload = JSON.parse(event.event_json);
      return JSON.stringify({ ...event, event_json: JSON.stringify({ type: "command_committed", revision: payload.revision }) });
    };

    // Set up SSE
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    reply.raw.flushHeaders();

    // Send historical events
    for (const event of historical) {
      reply.raw.write(`id: ${event.cursor}\ndata: ${serialize(event)}\n\n`);
    }

    let lastCursor =
      historical.length > 0
        ? (historical[historical.length - 1]?.cursor ?? afterCursor)
        : afterCursor;

    // If session is completed, send a completion event and close
    const anonymousReplay = publicCompetitionReplay && !extractToken(request);
    if (session.status === "completed" && (anonymousReplay || !canConverse(session, deps.clock.epochMs())) || session.status === "cancelled") {
      reply.raw.write(
        `event: ${session.status === 'cancelled' ? 'cancelled' : 'completed'}\ndata: ${JSON.stringify({ session_id: sessionId })}\n\n`,
      );
      reply.raw.end();
      return;
    }

    // Subscribe to live events
    const unsubscribe = deps.eventBroker.subscribe(sessionId, (event) => {
      if (visible(event) && event.cursor > lastCursor) {
        lastCursor = event.cursor;
        try {
          reply.raw.write(`id: ${event.cursor}\ndata: ${serialize(event)}\n\n`);
          const latest = deps.sessionRepo.findById(sessionId);
          if (event.type === 'session_cancelled' || (event.type === "command_committed" && latest?.status === "completed" && !canConverse(latest, deps.clock.epochMs()) &&
              JSON.parse(event.event_json).revision === latest.revision)) {
            reply.raw.write(`event: ${event.type === 'session_cancelled' ? 'cancelled' : 'completed'}\ndata: ${JSON.stringify({ session_id: sessionId })}\n\n`);
            reply.raw.end();
            unsubscribe();
          }
        } catch {
          unsubscribe();
        }
      }
    });

    streams.add(reply.raw);
    // Heartbeat to keep connection alive
    const heartbeat = setInterval(() => {
      try {
        const latest = deps.sessionRepo.findById(sessionId);
        if (latest?.status === 'completed' && !canConverse(latest, deps.clock.epochMs())) {
          reply.raw.write('event: completed\ndata: {}\n\n'); reply.raw.end();
        } else reply.raw.write(": heartbeat\n\n");
      } catch {
        clearInterval(heartbeat);
        unsubscribe();
      }
    }, 15000);

    // Clean up on close
    // Resolve on disconnect so request handlers do not accumulate forever.
    await new Promise<void>((resolve) => {
      reply.raw.on("close", () => {
        streams.delete(reply.raw);
        clearInterval(heartbeat);
        unsubscribe();
        resolve();
      });
    });
  });
}
