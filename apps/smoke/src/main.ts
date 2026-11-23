import assert from "node:assert/strict";
import type { TableSnapshot } from "../../../packages/protocol/src/table.js";

const base = process.env.GAME_SERVER_URL ?? "http://127.0.0.1:3001";
async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${base}/v1${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await response.json();
  assert(response.ok, JSON.stringify(data));
  return data as T;
}

await request("/health");
const room = await request<{ session_id: string; room_code: string; host_token: string }>("/sessions", { scene: "last-night-train", visibility: "public" });
await request(`/sessions/${room.session_id}/start`, { host_token: room.host_token });
console.log(`Created room ${room.room_code}; watching actual HTTP/SSE until completion.`);

let last = -1;
let reconnects = 0;
let eventCount = 0;
let completed = false;
const cursors = new Set<number>();
const deadline = Date.now() + 90_000;
while (!completed && Date.now() < deadline) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, deadline - Date.now()));
  const response = await fetch(`${base}/v1/sessions/${room.session_id}/events?after=-1`, {
    headers: last >= 0 ? { "Last-Event-ID": String(last) } : {}, signal: controller.signal,
  });
  assert.equal(response.status, 200);
  assert(response.headers.get("content-type")?.includes("text/event-stream"));
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let deliberatelyDisconnect = false;
  try {
    while (!completed && !deliberatelyDisconnect) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      let boundary: number;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        const frame = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
        if (frame.startsWith("event: completed")) { completed = true; break; }
        const idLine = frame.split("\n").find((line) => line.startsWith("id: "));
        if (!idLine) continue;
        const cursor = Number(idLine.slice(4));
        assert.equal(cursor, last + 1, "SSE must neither skip nor repeat a persisted cursor");
        assert(!cursors.has(cursor)); cursors.add(cursor); last = cursor; eventCount += 1;
        if (eventCount === 12 && reconnects === 0) { deliberatelyDisconnect = true; break; }
      }
    }
  } finally { controller.abort(); clearTimeout(timer); await reader.cancel().catch(() => {}); }
  if (deliberatelyDisconnect) { reconnects += 1; console.log(`Disconnected at cursor ${last}; resuming with Last-Event-ID.`); }
}
assert(completed, "Session did not finish within 90 seconds");
const view = await request<TableSnapshot>(`/sessions/${room.session_id}/table`);
const replay = await request<TableSnapshot>(`/sessions/${room.session_id}/table?cursor=${view.latestCursor}`);
const report = await request<{ agents: unknown[] }>(`/sessions/${room.session_id}/report`);
assert.equal(view.revision, 12); assert.equal(view.status, "completed");
assert.equal(view.feed.filter((e) => e.type === "shout").length, 12);
assert.equal(view.feed.filter((e) => e.type === "reply").length, 33);
assert.equal(view.reactions.filter((t) => t.status === "silent").length, 3);
assert.equal(view.reactions.filter((t) => ["queued", "running"].includes(t.status)).length, 0);
assert.equal(report.agents.length, 4);
assert.deepEqual(replay.result, view.result); assert.deepEqual(replay.items, view.items);
assert.equal(reconnects, 1);
assert.equal(last, view.latestCursor);
console.log(JSON.stringify({ status: "passed", room_code: room.room_code, session_id: room.session_id,
  actions: view.revision, shouts: 12, replies: 33, silent: 3, sse_events: eventCount,
  reconnects, replay: "matches persisted result", mode: "script agents over local HTTP" }, null, 2));
