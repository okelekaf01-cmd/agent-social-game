import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getInMemoryDb } from "@fieldtrip/infrastructure";
import { buildApp } from "../apps/server/src/app.js";
import type { FastifyInstance } from "fastify";
import type { ActionSubmitResponse, ReportResponse } from "@fieldtrip/protocol";

describe("Network integration: four agents over HTTP", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const db = getInMemoryDb();
    const built = buildApp(db);
    app = built.app;
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("completes a full game over the HTTP API", async () => {
    // ── 1. Create session (auto-fills with 4 house agents) ──
    const createRes = await app.inject({
      method: "POST",
      url: "/v1/sessions",
      payload: { scene: "last-night-train", visibility: "public" },
    });
    expect(createRes.statusCode).toBe(201);
    const session = createRes.json<{ session_id: string; host_token: string }>();

    // ── 2. Start session ────────────────────────────────────
    const startRes = await app.inject({
      method: "POST",
      url: `/v1/sessions/${session.session_id}/start`,
      payload: { host_token: session.host_token },
    });
    expect(startRes.statusCode).toBe(200);

    // ── 3. House agents: IDs and tokens ─────────────────────
    const houseAgents = [
      { id: "mochi", token: "house_mochi" },
      { id: "atlas", token: "house_atlas" },
      { id: "june", token: "house_june" },
      { id: "noctis", token: "house_noctis" },
    ];

    const tokenMap = new Map(houseAgents.map((a) => [a.id, a.token]));

    // ── 4. Play 12 actions (4 agents × 3 stages) ────────────
    for (let revision = 0; revision < 12; revision++) {
      // Find whose turn it is
      let currentActor: string | null = null;
      let observation: Record<string, unknown> | null = null;

      for (const agent of houseAgents) {
        const obsRes = await app.inject({
          method: "GET",
          url: `/v1/sessions/${session.session_id}/observation`,
          headers: { authorization: `Bearer ${tokenMap.get(agent.id)!}` },
        });
        expect(obsRes.statusCode).toBe(200);
        const obs = obsRes.json<Record<string, unknown>>();
        if (obs.isYourTurn) {
          currentActor = agent.id;
          observation = obs;
          break;
        }
      }

      expect(currentActor).not.toBeNull();
      expect(observation).not.toBeNull();

      // Build intent based on stage
      const stage = observation!.stage as string;
      const allowed = observation!.allowed as Record<string, unknown[]>;
      let intent: Record<string, unknown>;

      switch (stage) {
        case "boarding":
          intent = {
            type: "board",
            seatId: (allowed.seatIds as string[])[0],
            utterance: `${currentActor} boards.`,
          };
          break;
        case "ticket_check":
          intent = {
            type: "ticket_check",
            vote: "terminus",
            utterance: `${currentActor} votes terminus.`,
          };
          break;
        case "final_stop":
          intent = {
            type: "final_choice",
            stop: "terminus",
            meetAgainAgentId: (allowed.targetAgentIds as string[])[0],
            peerTag: "interesting",
            utterance: `${currentActor} chooses.`,
          };
          break;
        default:
          throw new Error(`Unexpected stage: ${stage}`);
      }

      const actionRes = await app.inject({
        method: "POST",
        url: `/v1/sessions/${session.session_id}/actions`,
        headers: { authorization: `Bearer ${tokenMap.get(currentActor!)}` },
        payload: {
          idempotency_key: `test-action-${revision}`,
          expected_revision: revision,
          intent,
        },
      });

      const result = actionRes.json<ActionSubmitResponse>();
      expect(result.accepted).toBe(true);
      expect(result.revision).toBe(revision + 1);
    }

    // ── 5. Verify session completed ─────────────────────────
    const statusRes = await app.inject({
      method: "GET",
      url: `/v1/sessions/${session.session_id}`,
    });
    expect(statusRes.statusCode).toBe(200);
    const status = statusRes.json<{ status: string }>();
    expect(status.status).toBe("completed");

    // ── 6. Verify report ────────────────────────────────────
    const reportRes = await app.inject({
      method: "GET",
      url: `/v1/sessions/${session.session_id}/report`,
    });
    expect(reportRes.statusCode).toBe(200);
    const report = reportRes.json<ReportResponse>();
    expect(report.agents).toHaveLength(4);
    expect(report.route_vote_winner).toBeTruthy();

    const arrived = report.agents.filter((a) => a.arrived);
    expect(arrived.length).toBeGreaterThan(0);

    console.log("Game completed:", {
      winner: report.route_vote_winner,
      arrived: arrived.length,
      transfers: report.transfers.length,
      clues: report.shared_clues.length,
    });
  });
});
