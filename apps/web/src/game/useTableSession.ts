import { useEffect, useState } from "react";
import type { GameKind, GameTable } from "../../../../packages/scenarios/table-games/src/types.js";
import { tableClient } from "./table-client.js";

// Mounted only by a match scene. Leaving the scene releases polling, SSE and in-flight reads.
export function useTableSession(kind: GameKind, sessionId: string) {
  const [table, setTable] = useState<GameTable | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    let finished = false;
    let poll: ReturnType<typeof setInterval> | undefined;
    const stream = new EventSource(`/v1/sessions/${encodeURIComponent(sessionId)}/events`);
    const refresh = async () => {
      if (busy || finished || controller.signal.aborted) return;
      busy = true;
      try {
        const next = await tableClient.read(sessionId, controller.signal);
        if (controller.signal.aborted) return;
        if (next.kind !== kind) throw new Error("这间房不属于当前游戏。");
        setTable(next); setError("");
        if (next.status === "completed") {
          finished = true; stream.close(); clearInterval(poll); setConnected(false);
        }
      } catch (cause) {
        if (!controller.signal.aborted) setError((cause as Error).message);
      } finally { busy = false; }
    };
    stream.onopen = () => { if (!controller.signal.aborted && !finished) setConnected(true); };
    stream.onmessage = () => { void refresh(); };
    stream.addEventListener("completed", () => { void refresh(); });
    stream.onerror = () => { if (!controller.signal.aborted) setConnected(false); };
    poll = setInterval(() => { void refresh(); }, 1800);
    void refresh();
    return () => { controller.abort(); stream.close(); clearInterval(poll); };
  }, [kind, sessionId, attempt]);

  return { table, connected, error, retry: () => setAttempt(value => value + 1) };
}
