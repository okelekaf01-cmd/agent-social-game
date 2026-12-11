import type { GameKind, GameTable } from './PublicTable.js';
import type { PlayerRoom } from './SeatView.js';
export class ApiError extends Error { constructor(message: string, public readonly status: number) { super(message); } }
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/v1' + path, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000), headers: { 'Content-Type': 'application/json', ...init?.headers } });
  const body = await response.json();
  if (!response.ok) throw new ApiError(body.error?.reason || '连接失败，请重试。', response.status);
  return body;
}
let serverOffset = 0;
export function tableNow() { return Date.now() + serverOffset; }
export async function readTable(id: string, signal?: AbortSignal, cursor?: number): Promise<GameTable> {
  const sent = Date.now();
  const table = await request<GameTable>(`/sessions/${encodeURIComponent(id)}/table${cursor === undefined ? '' : '?cursor=' + cursor}`, { signal });
  if (cursor === undefined && table.serverNow) {
    const stamp = Date.parse(table.serverNow);
    if (Number.isFinite(stamp)) serverOffset = stamp - (sent + Date.now()) / 2;
  }
  return table;
}
export function createTable(kind: GameKind, signal: AbortSignal): Promise<{ session_id: string; room_code: string }> {
  return request('/player/sessions', { method: 'POST', body: JSON.stringify({ kind }), signal });
}
export function readRoom(code: string, signal?: AbortSignal): Promise<PlayerRoom> { return request(`/player/rooms/${encodeURIComponent(code)}`, { signal }); }
export function roomAction(code: string, action: 'join' | 'fill' | 'start' | 'cancel' | 'leave' | 'rematch', signal?: AbortSignal): Promise<PlayerRoom> {
  return request(`/player/rooms/${encodeURIComponent(code)}/${action}`, { method: 'POST', body: '{}', signal });
}
