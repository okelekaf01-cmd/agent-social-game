// Deterministic ID generation using crypto.randomUUID plus prefix.
// Uses crypto.randomUUID() which is available in Node 19+.
import { randomUUID } from "node:crypto";

export function newAgentId(): string {
  return `agent_${randomUUID()}`;
}

export function newSessionId(): string {
  return `ses_${randomUUID()}`;
}

export function newTaskId(): string {
  return `task_${randomUUID()}`;
}

export function newIdempotencyKey(agentId: string, revision: number): string {
  return `${agentId}:r${revision}:${randomUUID().slice(0, 8)}`;
}
