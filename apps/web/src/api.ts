import type {
  EventRow,
  GameReport,
  HostedRoom,
  PublicSession,
  RoomJoinResult,
  SessionSummary,
  Visibility
} from "./types.js";

interface ApiErrorBody {
  readonly error?: {
    readonly code?: string;
    readonly reason?: string;
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers
    }
  });
  if (!response.ok) {
    let reason = `${response.status} ${response.statusText}`;
    try {
      const body = (await response.json()) as ApiErrorBody;
      reason = body.error?.reason ?? reason;
    } catch {
      // Keep the HTTP status when the response is not JSON.
    }
    throw new Error(reason);
  }
  return (await response.json()) as T;
}

export async function listPublicSessions(): Promise<readonly PublicSession[]> {
  return request<readonly PublicSession[]>("/v1/public/sessions?limit=8");
}

export async function createRoom(
  visibility: Visibility
): Promise<HostedRoom> {
  return request<HostedRoom>("/v1/sessions", {
    method: "POST",
    body: JSON.stringify({
      scene: "last-night-train",
      visibility,
      reserve_user_seat: true
    })
  });
}

export async function getRoom(roomCode: string): Promise<SessionSummary> {
  return request<SessionSummary>(`/v1/sessions/room/${encodeURIComponent(roomCode)}`);
}

export async function joinRoom(
  roomCode: string,
  agentId: string,
  accessToken: string
): Promise<RoomJoinResult> {
  return request<RoomJoinResult>(
    `/v1/sessions/room/${encodeURIComponent(roomCode)}/join`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ agent_id: agentId })
    }
  );
}

export async function startRoom(sessionId: string, hostToken: string): Promise<void> {
  await request(`/v1/sessions/${sessionId}/start`, {
    method: "POST",
    body: JSON.stringify({ host_token: hostToken })
  });
}

export async function getSession(sessionId: string): Promise<SessionSummary> {
  return request<SessionSummary>(`/v1/sessions/${sessionId}`);
}

export async function getReport(sessionId: string): Promise<GameReport> {
  return request<GameReport>(`/v1/sessions/${sessionId}/report`);
}

export function subscribeToEvents(
  sessionId: string,
  after: number,
  onEvent: (event: EventRow) => void,
  onCompleted: () => void,
  onConnectionChange: (connected: boolean) => void
): () => void {
  const source = new EventSource(`/v1/sessions/${sessionId}/events?after=${after}`);
  source.onopen = () => onConnectionChange(true);
  source.onmessage = (message) => {
    onEvent(JSON.parse(message.data) as EventRow);
  };
  source.addEventListener("completed", () => {
    onCompleted();
    source.close();
  });
  source.onerror = () => onConnectionChange(false);
  return () => source.close();
}
