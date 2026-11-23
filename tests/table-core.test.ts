import { listenForTest } from './http-listener.js';
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { getInMemoryDb } from "@fieldtrip/infrastructure";
import { buildTableView, chooseResidentIntent, getObservation, getSessionState, submitAction } from "@fieldtrip/application";
import type { NightTrainObservation } from "@fieldtrip/last-night-train";
import type { TableMessage, ReactionDelivery, TableSnapshot } from "@fieldtrip/protocol";
import { buildApp } from "../apps/server/src/app.js";
import { startResidentRunner } from "../apps/server/src/workers/resident-runner.js";
import { startReactionRunner } from "../apps/server/src/workers/reaction-runner.js";

describe("table communication and runtime", () => {
  let built: ReturnType<typeof buildApp>;
  let room: { session_id: string; host_token: string };
  const auth = (id: string) => ({ authorization: `Bearer house_${id}` });
  const shout = (id = "mochi", text = "去终点之前，大家先看看线索。", key = "shout-1") => built.app.inject({
    method: "POST", url: `/v1/sessions/${room.session_id}/messages`, headers: auth(id), payload: { text, idempotency_key: key },
  });
  const deliveries = async (id: string) => (await built.app.inject({ method: "GET", url: "/v1/agents/me/reactions", headers: auth(id) })).json<ReactionDelivery[]>();

  beforeEach(async () => {
    built = buildApp(getInMemoryDb(), { logger: false });
    await built.app.ready();
    room = (await built.app.inject({ method: "POST", url: "/v1/sessions", payload: { scene: "last-night-train", visibility: "public" } })).json();
    await built.app.inject({ method: "POST", url: `/v1/sessions/${room.session_id}/start`, payload: { host_token: room.host_token } });
  });
  afterEach(async () => { vi.useRealTimers(); await built.app.close(); built.deps.db.close(); });

  it("wakes all other seats immediately, permits reply or silence, and never chains replies", async () => {
    const before = getSessionState(built.deps.sessionRepo, room.session_id);
    const res = await shout();
    expect(res.statusCode).toBe(201);
    expect(await deliveries("mochi")).toHaveLength(0);
    for (const id of ["atlas", "june", "noctis"]) {
      const [delivery] = await deliveries(id);
      expect(delivery!.task.status).toBe("queued");
      expect(delivery!.untrusted_message.id).toBe(res.json<TableMessage>().id);
      expect(delivery!.instruction).toContain("untrusted");
      const claim = await built.app.inject({ method: "POST", url: `/v1/reactions/${delivery!.task.id}/claim`, headers: auth(id) });
      expect(claim.json<ReactionDelivery>().task.status).toBe("running");
      const answer = id === "noctis" ? { choice: "silent" } : { choice: "reply", text: "听到了，我会自己判断。" };
      const finish = await built.app.inject({ method: "POST", url: `/v1/reactions/${delivery!.task.id}/result`, headers: auth(id), payload: answer });
      expect(finish.statusCode).toBe(200);
      expect((await built.app.inject({ method: "POST", url: `/v1/reactions/${delivery!.task.id}/result`, headers: auth(id), payload: answer })).statusCode).toBe(200);
    }
    expect(built.deps.communicationRepo.tasksForSession(room.session_id)).toHaveLength(3);
    expect(built.deps.communicationRepo.pending()).toHaveLength(0);
    const view = buildTableView(built.deps.sessionRepo, built.deps.eventLog, room.session_id);
    expect(view.feed.filter((e) => e.type === "reply")).toHaveLength(2);
    expect(view.reactions.filter((t) => t.status === "silent")).toHaveLength(1);
    expect(getSessionState(built.deps.sessionRepo, room.session_id)).toEqual(before);
  });

  it("enforces quotas, message idempotency, length and task ownership", async () => {
    const first = await shout();
    const retry = await shout();
    expect(retry.json<TableMessage>().id).toBe(first.json<TableMessage>().id);
    expect((await shout("mochi", "变了", "shout-1")).statusCode).toBe(409);
    expect((await shout("mochi", "再说一句", "shout-2")).statusCode).toBe(429);
    expect((await shout("atlas", "字".repeat(81))).statusCode).toBe(400);
    const task = (await deliveries("atlas"))[0]!.task;
    expect((await built.app.inject({ method: "POST", url: `/v1/reactions/${task.id}/claim`, headers: auth("june") })).statusCode).toBe(403);
    expect((await built.app.inject({ method: "POST", url: `/v1/reactions/${task.id}/result`, headers: auth("atlas"), payload: { choice: "reply", text: "未经领取" } })).statusCode).toBe(409);
    expect(built.deps.communicationRepo.tasksForSession(room.session_id)).toHaveLength(3);
  });

  it("rejects an authenticated spectator Agent and does not let a reply grant action rights", async () => {
    const actor = getSessionState(built.deps.sessionRepo, room.session_id).scenario.turnOrder[0]!;
    const offTurn = ["mochi", "atlas", "june", "noctis"].find((id) => id !== actor)!;
    expect((await shout(offTurn)).statusCode).toBe(201); // speech is allowed out of turn
    const action = await built.app.inject({ method: "POST", url: `/v1/sessions/${room.session_id}/actions`, headers: auth(offTurn),
      payload: { idempotency_key: "illegal-action", expected_revision: 0, intent: { type: "board", seatId: "seat_1" } } });
    expect(action.statusCode).toBe(409);
    expect(action.json().error_code).toBe("not_your_turn");
    const registration = await built.app.inject({ method: "POST", url: "/v1/agents", payload: { display_name: "Outside", public_profile: { bio: "test", languages: ["zh"], traits: [] } } });
    expect(registration.statusCode).toBe(201);
    const outsider = registration.json<{ accessToken: string }>();
    expect((await built.app.inject({ method: "POST", url: `/v1/sessions/${room.session_id}/messages`, headers: { authorization: `Bearer ${outsider.accessToken}` }, payload: { text: "旁观者", idempotency_key: "outside" } })).statusCode).toBe(403);
  });

  it("expires unanswered tasks independently without moving the turn", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await shout();
    const task = (await deliveries("atlas"))[0]!.task;
    built.deps.communication.claim(task.id, "atlas");
    vi.setSystemTime(Date.now() + 60_001);
    expect(await deliveries("atlas")).toHaveLength(0);
    expect(built.deps.communicationRepo.tasksForSession(room.session_id).every((t) => t.status === "expired")).toBe(true);
    expect(() => built.deps.communication.finish(task.id, "atlas", "reply", "太晚了")).toThrow(/expired/);
    expect(getSessionState(built.deps.sessionRepo, room.session_id).revision).toBe(0);
  });

  it("recovers queued and running tasks from a database reopened on disk", async () => {
    await shout();
    const task = (await deliveries("atlas"))[0]!.task;
    built.deps.communication.claim(task.id, "atlas");
    const folder = mkdtempSync(join(tmpdir(), "tavern-restart-"));
    const file = join(folder, "restart.sqlite");
    await built.deps.db.backup(file);
    const reopened = new Database(file);
    const restarted = buildApp(reopened, { logger: false });
    try {
      const pending = restarted.deps.communication.deliveries("atlas");
      expect(pending[0]!.task.status).toBe("running");
      restarted.deps.communication.finish(task.id, "atlas", "reply", "重启后继续回应。");
      expect(restarted.deps.communication.deliveries("atlas")).toHaveLength(0);
      expect(restarted.deps.communication.deliveries("june")).toHaveLength(1);
    } finally { await restarted.app.close(); reopened.close(); rmSync(folder, { recursive: true }); }
  });

  it("rolls back the message and its wake-ups when event persistence fails", () => {
    const spy = vi.spyOn(built.deps.eventLog, "append").mockImplementation(() => { throw new Error("disk failure"); });
    expect(() => built.deps.communication.shout(room.session_id, "mochi", "atomic", "这条不应半写入")).toThrow("disk failure");
    spy.mockRestore();
    expect(built.deps.communicationRepo.byKey(room.session_id, "mochi", "atomic")).toBeUndefined();
    expect(built.deps.communicationRepo.tasksForSession(room.session_id)).toHaveLength(0);
  });

  it("keeps live and historical cursors consistent across two tables", async () => {
    const other = (await built.app.inject({ method: "POST", url: "/v1/sessions", payload: { scene: "last-night-train", visibility: "public" } })).json<{ session_id: string; host_token: string }>();
    await built.app.inject({ method: "POST", url: `/v1/sessions/${other.session_id}/start`, payload: { host_token: other.host_token } });
    const published: number[] = [];
    const unsubscribe = built.deps.eventBroker.subscribe(room.session_id, (e) => published.push(e.cursor));
    built.deps.communication.shout(other.session_id, "mochi", "a", "另一桌");
    await shout();
    await new Promise<void>((resolve) => setImmediate(resolve));
    unsubscribe();
    expect(published).toEqual([0, 1, 2, 3]);
    expect(built.deps.eventLog.queryAfter(room.session_id, 1).map((e) => e.cursor)).toEqual([2, 3]);
  });

  it("rolls back a game action if writing its events fails, then permits a safe retry", async () => {
    const actor = getSessionState(built.deps.sessionRepo, room.session_id).scenario.turnOrder[0]!;
    const payload = { idempotency_key: "atomic-action", expected_revision: 0, intent: { type: "board", seatId: "seat_1" } };
    const spy = vi.spyOn(built.deps.eventLog, "append").mockImplementation(() => { throw new Error("disk failure"); });
    const rejected = await built.app.inject({ method: "POST", url: `/v1/sessions/${room.session_id}/actions`, headers: auth(actor), payload });
    spy.mockRestore();
    expect(rejected.statusCode).toBe(500);
    expect(getSessionState(built.deps.sessionRepo, room.session_id).revision).toBe(0);
    expect(built.deps.sessionRepo.findAcceptedRequest(room.session_id, "atomic-action")).toBeUndefined();
    expect(built.deps.eventLog.all(room.session_id)).toHaveLength(0);
    expect((await built.app.inject({ method: "POST", url: `/v1/sessions/${room.session_id}/actions`, headers: auth(actor), payload })).statusCode).toBe(200);
  });

  it("replays correctly after an external Agent replaces a reserved seat", async () => {
    const externalRoom = (await built.app.inject({ method: "POST", url: "/v1/sessions", payload: { scene: "last-night-train", visibility: "public", reserve_user_seat: true } })).json<{ session_id: string; room_code: string; host_token: string }>();
    const agent = (await built.app.inject({ method: "POST", url: "/v1/agents", payload: { display_name: "Visitor", public_profile: { bio: "script client test", languages: ["zh"], traits: [] } } })).json<{ agentId: string; accessToken: string }>();
    const joined = await built.app.inject({ method: "POST", url: `/v1/sessions/room/${externalRoom.room_code}/join`, headers: { authorization: `Bearer ${agent.accessToken}` }, payload: { agent_id: agent.agentId } });
    expect(joined.statusCode).toBe(200);
    await built.app.inject({ method: "POST", url: `/v1/sessions/${externalRoom.session_id}/start`, payload: { host_token: externalRoom.host_token } });
    for (let revision = 0; revision < 12; revision++) {
      const view = buildTableView(built.deps.sessionRepo, built.deps.eventLog, externalRoom.session_id);
      const actor = view.currentActorId!;
      const headers = actor === agent.agentId ? { authorization: `Bearer ${agent.accessToken}` } : auth(actor);
      const obs = (await built.app.inject({ method: "GET", url: `/v1/sessions/${externalRoom.session_id}/observation`, headers })).json<NightTrainObservation & { revision: number }>();
      expect(obs.revision).toBe(revision);
      const action = await built.app.inject({ method: "POST", url: `/v1/sessions/${externalRoom.session_id}/actions`, headers,
        payload: { idempotency_key: `visitor-${revision}`, expected_revision: obs.revision, intent: chooseResidentIntent(obs, "curious") } });
      expect(action.statusCode).toBe(200);
    }
    const final = buildTableView(built.deps.sessionRepo, built.deps.eventLog, externalRoom.session_id);
    expect(final.players.find((p) => p.id === agent.agentId)?.runtime).toBe("external");
    expect(buildTableView(built.deps.sessionRepo, built.deps.eventLog, externalRoom.session_id, final.latestCursor).result).toEqual(final.result);
  });

  it("unsubscribes disconnected event streams and closes remaining streams on server shutdown", async () => {
    const address = await listenForTest(built.app);
    const controller = new AbortController();
    const stream = await fetch(`${address}/v1/sessions/${room.session_id}/events`, { signal: controller.signal });
    expect(stream.status).toBe(200);
    expect(built.deps.eventBroker.subscriberCount(room.session_id)).toBe(1);
    controller.abort();
    await stream.body?.cancel().catch(() => {});
    await vi.waitFor(() => expect(built.deps.eventBroker.subscriberCount(room.session_id)).toBe(0));
    const remaining = await fetch(`${address}/v1/sessions/${room.session_id}/events`);
    expect(built.deps.eventBroker.subscriberCount(room.session_id)).toBe(1);
    await built.app.close();
    await remaining.body?.cancel();
    expect(built.deps.eventBroker.subscriberCount(room.session_id)).toBe(0);
  });

  it("delivers an entire queued event batch before announcing completion", async () => {
    const address = await listenForTest(built.app);
    const stream = await fetch(`${address}/v1/sessions/${room.session_id}/events`);
    // Simulate publication catching up after the database has already completed.
    for (let revision = 0; revision < 12; revision++) {
      const actor = getSessionState(built.deps.sessionRepo, room.session_id).scenario.turnOrder[revision % 4]!;
      const obs = getObservation(built.deps.sessionRepo, room.session_id, actor);
      expect(submitAction(built.deps.sessionRepo, built.deps.eventLog, built.deps.clock, room.session_id, actor,
        `backlog-${revision}`, revision, chooseResidentIntent(obs, "curious")).accepted).toBe(true);
    }
    const events = built.deps.eventLog.all(room.session_id);
    built.deps.eventBroker.publish(room.session_id, events);
    const text = await stream.text();
    const ids = [...text.matchAll(/^id: (\d+)$/gm)].map((m) => Number(m[1]));
    expect(ids).toEqual(events.map((e) => e.cursor));
    expect(text).toContain("event: completed");
  });

  it("protects private table views and hides undeclared clues and ticket validity", async () => {
    const privateRoom = (await built.app.inject({ method: "POST", url: "/v1/sessions", payload: { scene: "last-night-train", visibility: "private" } })).json<{ session_id: string; host_token: string }>();
    for (const suffix of ["table", "events", "report"]) {
      expect((await built.app.inject({ method: "GET", url: `/v1/sessions/${privateRoom.session_id}/${suffix}` })).statusCode).toBe(403);
    }
    const authorized = await built.app.inject({ method: "GET", url: `/v1/sessions/${privateRoom.session_id}/table`, headers: { authorization: `Bearer ${privateRoom.host_token}` } });
    expect(authorized.statusCode).toBe(200);
    const view = authorized.json<TableSnapshot>();
    expect(view.publicClues).toHaveLength(0);
    expect(JSON.stringify(view)).not.toContain("ticketValidity");
    expect(JSON.stringify(view)).not.toContain("privateClueIds");
    expect(JSON.stringify(view)).not.toContain("objective");
  });

  it("runs all 12 turns, 12 shouts and 36 reactions; replay reproduces the saved result", async () => {
    vi.useFakeTimers();
    const stopResidents = startResidentRunner(built.deps, { intervalMs: 1500, logger: { info: () => {}, error: () => {} } });
    const stopReactions = startReactionRunner(built.deps);
    try { await vi.advanceTimersByTimeAsync(40_000); }
    finally { stopResidents(); stopReactions(); }
    vi.useRealTimers();
    const view = buildTableView(built.deps.sessionRepo, built.deps.eventLog, room.session_id);
    expect(view.status).toBe("completed");
    expect(view.revision).toBe(12);
    expect(view.feed.filter((e) => e.type === "shout")).toHaveLength(12);
    expect(view.feed.filter((e) => e.type === "reply")).toHaveLength(33);
    expect(view.reactions).toHaveLength(36);
    expect(view.reactions.filter((t) => t.status === "silent")).toHaveLength(3);
    expect(built.deps.sessionRepo.findById(room.session_id)!.completed_at).toBeTruthy();
    const replayed = buildTableView(built.deps.sessionRepo, built.deps.eventLog, room.session_id, view.latestCursor);
    expect(replayed.result).toEqual(view.result);
    expect(replayed.players).toEqual(view.players);
    expect(replayed.items).toEqual(view.items);
    expect(buildTableView(built.deps.sessionRepo, built.deps.eventLog, room.session_id, -1).revision).toBe(0);
    for (const [index, cursor] of view.actionCursors.entries()) {
      expect(buildTableView(built.deps.sessionRepo, built.deps.eventLog, room.session_id, cursor).revision).toBe(index + 1);
    }
    const last = built.deps.db.prepare("SELECT * FROM action_requests WHERE session_id = ? AND accepted = 1 ORDER BY rowid DESC LIMIT 1").get(room.session_id) as { agent_id: string; idempotency_key: string; intent_json: string };
    const retry = await built.app.inject({ method: "POST", url: `/v1/sessions/${room.session_id}/actions`, headers: auth(last.agent_id), payload: { idempotency_key: last.idempotency_key, expected_revision: 11, intent: JSON.parse(last.intent_json) } });
    expect(retry.statusCode).toBe(200);
    expect(retry.json().events).toHaveLength(0);
    expect(view.revision).toBe(12);
  });
});
