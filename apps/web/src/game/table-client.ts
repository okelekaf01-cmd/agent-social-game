import type { GameKind, GameTable } from "../../../../packages/scenarios/table-games/src/types.js";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/v1${path}`, {
    ...init, headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.reason ?? "连接失败，请重试。");
  return body as T;
}

export const tableClient = {
  read(sessionId: string, signal: AbortSignal, cursor?: number): Promise<GameTable> {
    return request(`/sessions/${encodeURIComponent(sessionId)}/table${cursor === undefined ? "" : `?cursor=${cursor}`}`, { signal });
  },
  async createAndStart(kind: GameKind): Promise<string> {
    const room = await request<{ session_id: string; host_token: string }>("/sessions", {
      method: "POST", body: JSON.stringify({ scene: kind, visibility: "public" }),
    });
    await request(`/sessions/${room.session_id}/start`, {
      method: "POST", body: JSON.stringify({ host_token: room.host_token }),
    });
    return room.session_id;
  },
};
