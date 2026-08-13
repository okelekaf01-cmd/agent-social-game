import type { FastifyInstance } from "fastify";
import { eventsQuerySchema, ErrorCode } from "@fieldtrip/protocol";
import type { AppDeps } from "../app.js";

export function eventRoutes(app: FastifyInstance, deps: AppDeps): void {
  // GET /v1/sessions/:id/events — SSE event stream
  app.get("/v1/sessions/:id/events", async (request, reply) => {
    const { id: sessionId } = request.params as { id: string };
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

    const afterCursor = query.after ?? -1;

    // Send historical events first
    const historical = deps.eventLog.queryAfter(sessionId, afterCursor);

    // Set up SSE
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    // Send historical events
    for (const event of historical) {
      reply.raw.write(`id: ${event.cursor}\ndata: ${JSON.stringify(event)}\n\n`);
    }

    let lastCursor =
      historical.length > 0
        ? (historical[historical.length - 1]?.cursor ?? afterCursor)
        : afterCursor;

    // If session is completed, send a completion event and close
    if (session.status === "completed") {
      reply.raw.write(
        `event: completed\ndata: ${JSON.stringify({ session_id: sessionId })}\n\n`,
      );
      reply.raw.end();
      return;
    }

    // Subscribe to live events
    const unsubscribe = deps.eventBroker.subscribe(sessionId, (event) => {
      if (event.cursor > lastCursor) {
        lastCursor = event.cursor;
        try {
          reply.raw.write(`id: ${event.cursor}\ndata: ${JSON.stringify(event)}\n\n`);
        } catch {
          unsubscribe();
        }
      }
    });

    // Heartbeat to keep connection alive
    const heartbeat = setInterval(() => {
      try {
        reply.raw.write(": heartbeat\n\n");
      } catch {
        clearInterval(heartbeat);
        unsubscribe();
      }
    }, 15000);

    // Clean up on close
    request.raw.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });

    // Don't let Fastify auto-send a response
    await new Promise(() => {
      // Never resolves — connection stays open until client disconnects
    });
  });
}
