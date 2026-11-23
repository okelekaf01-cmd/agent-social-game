import type { SessionRow } from "@fieldtrip/infrastructure";
/** Persisted completion time is the authority; reloads never renew the window. */
export function postgameUntil(row: SessionRow): string | null {
  if (row.status !== 'completed' || !row.completed_at || !['texas-holdem', 'werewolf'].includes(row.scenario_id)) return null;
  return new Date(Date.parse(row.completed_at) + 90_000).toISOString();
}
export function canConverse(row: SessionRow, now: number): boolean {
  const until = postgameUntil(row);
  return row.status === 'in_progress' || !!until && now < Date.parse(until);
}
