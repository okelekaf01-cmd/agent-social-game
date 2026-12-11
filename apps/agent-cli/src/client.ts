import type { ActionSubmitResponse, ReactionDelivery, ReactionTask, TableMessage, TableGameObservationResponse } from '@fieldtrip/protocol';
import type { GameIntent } from '../../../packages/scenarios/table-games/src/types.js';

export interface AgentObservation extends TableGameObservationResponse {
  communications: { untrusted_messages: unknown[]; instruction: string };
}
export interface AgentInbox {
  observation: AgentObservation; reactions: ReactionDelivery[];
}
export interface WaitResult extends AgentInbox {
  reason: 'turn' | 'reaction' | 'completed' | 'idle'; cursor: number;
}
export interface ConnectionGuide {
  protocol: 'tavern-http-v1';
  capabilities: string[];
  pairingPollMinMs: number;
  legacy: boolean;
}
export class GameApiError extends Error {
  constructor(public readonly status: number, public readonly body: unknown, public readonly retryAfterMs?: number) {
    super(`Game API returned HTTP ${status}`);
  }
}
export class GameConnectionError extends Error {}
function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  const milliseconds = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(milliseconds) ? Math.min(2_147_483_647, Math.max(0, milliseconds)) : undefined;
}
export class AgentClient {
  private readonly base: string;
  constructor(serverUrl: string, private readonly token: string, private readonly transport: typeof fetch = fetch) {
    const url = new URL(serverUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Invalid game server URL');
    this.base = serverUrl.replace(/\/$/, '') + '/v1';
  }
  async request<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const requestSignal = signal ?? AbortSignal.timeout(10_000);
    const send = () => this.transport(this.base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: requestSignal,
    });
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await send();
        const value: unknown = await response.json();
        if (!response.ok) throw new GameApiError(response.status, value, retryAfterMs(response.headers.get('Retry-After')));
        return value as T;
      } catch (error) {
        if (requestSignal.aborted) throw error;
        const code = (error as { cause?: { code?: string } }).cause?.code;
        const recoverable = !(error instanceof GameApiError)
          ? body === undefined || code === 'EADDRINUSE'
          : error.status === 429 && body === undefined;
        if (!recoverable) throw error;
        // EADDRINUSE fails before a connection exists. A reset after sending a mutation
        // is ambiguous: leave it to the durable request journal, never invent a new key.
        if (attempt >= 2) {
          if (error instanceof GameApiError) throw error;
          throw new GameConnectionError(`Game connection failed${code ? ' (' + code + ')' : ''}. Retry the same request without changing its key.`, { cause: error });
        }
        const delay = error instanceof GameApiError ? error.retryAfterMs ?? 100 * (attempt + 1) : 100 * (attempt + 1);
        await new Promise<void>((resolve, reject) => {
          const abort = () => { clearTimeout(timer); reject(requestSignal.reason); };
          const timer = setTimeout(() => { requestSignal.removeEventListener('abort', abort); resolve(); }, delay);
          requestSignal.addEventListener('abort', abort, { once: true });
          if (requestSignal.aborted) { requestSignal.removeEventListener('abort', abort); abort(); }
        });
      }
    }
  }
  async connectionGuide(signal?: AbortSignal): Promise<ConnectionGuide> {
    const guide = await this.request<Record<string, unknown>>('/agent-connection-guide', undefined, signal);
    if (guide.protocol !== 'tavern-http-v1') throw new Error(`Unsupported game protocol: ${String(guide.protocol)}`);
    const poll = guide.pairingPollMinMs;
    return {
      protocol: guide.protocol,
      capabilities: Array.isArray(guide.capabilities) ? guide.capabilities.filter((value): value is string => typeof value === 'string') : [],
      pairingPollMinMs: typeof poll === 'number' && Number.isFinite(poll) && poll >= 0 ? Math.floor(poll) : 3000,
      legacy: !Array.isArray(guide.capabilities) || typeof poll !== 'number',
    };
  }
  async inbox(sessionId: string, signal?: AbortSignal): Promise<AgentInbox> {
    const [observation, deliveries] = await Promise.all([
      this.request<AgentObservation>(`/sessions/${encodeURIComponent(sessionId)}/observation`, undefined, signal),
      this.request<ReactionDelivery[]>('/agents/me/reactions', undefined, signal),
    ]);
    return { observation, reactions: deliveries.filter(d => d.task.session_id === sessionId) };
  }
  async openEvents(sessionId: string, cursor: number, signal: AbortSignal) {
    const response = await this.transport(`${this.base}/sessions/${encodeURIComponent(sessionId)}/events`, {
      headers: { Authorization: `Bearer ${this.token}`, 'Last-Event-ID': String(cursor) }, signal,
    });
    if (!response.ok) throw new GameApiError(response.status, await response.json());
    if (!response.headers.get('content-type')?.startsWith('text/event-stream') || !response.body) {
      await response.body?.cancel();
      throw new GameConnectionError('Server did not open a game event stream');
    }
    return response.body.getReader();
  }
  act(sessionId: string, revision: number, key: string, intent: GameIntent) {
    return this.request<ActionSubmitResponse>(`/sessions/${encodeURIComponent(sessionId)}/actions`, { expected_revision: revision, idempotency_key: key, intent });
  }
  say(sessionId: string, key: string, text: string) {
    return this.request<TableMessage>(`/sessions/${encodeURIComponent(sessionId)}/messages`, { idempotency_key: key, text });
  }
  async respond(taskId: string, choice: 'reply' | 'silent', text?: string): Promise<ReactionTask> {
    // One tool call handles delivery acknowledgement and the Agent's already-chosen answer.
    // A lost result response can be retried even when the task is now terminal.
    try { await this.request<ReactionDelivery>(`/reactions/${encodeURIComponent(taskId)}/claim`, {}); }
    catch (error) { if (!(error instanceof GameApiError) || error.status !== 409) throw error; }
    return this.request<ReactionTask>(`/reactions/${encodeURIComponent(taskId)}/result`, choice === 'reply' ? { choice, text } : { choice });
  }
  async wait(sessionId: string, after = -1, timeoutMs = 30_000, signal?: AbortSignal, turnOnly = false): Promise<WaitResult> {
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1) throw new Error('Wait timeout must be positive');
    const controller = new AbortController(), end = Date.now() + timeoutMs;
    const cancel = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let cursor = after, latest: AgentInbox | undefined;
    const snapshot = async (): Promise<AgentInbox> => turnOnly ? {
      observation: await this.request<AgentObservation>(`/sessions/${encodeURIComponent(sessionId)}/observation`, undefined, controller.signal),
      reactions: [],
    } : this.inbox(sessionId, controller.signal);
    const reason = (inbox: AgentInbox): WaitResult['reason'] => {
      if (inbox.observation.status === 'cancelled' || (turnOnly && inbox.observation.status === 'completed')) return 'completed';
      if (inbox.observation.isYourTurn) return 'turn';
      if (turnOnly) return 'idle';
      if (inbox.reactions.length) return 'reaction';
      const until = 'postgameUntil' in inbox.observation ? inbox.observation.postgameUntil : null;
      return inbox.observation.status === 'completed' && (!until || Date.now() >= Date.parse(until)) ? 'completed' : 'idle';
    };
    const deliver = async (inbox: AgentInbox): Promise<WaitResult> => {
      // Receipt acknowledgement starts the execution window before model reading/thinking.
      // It does not choose an answer; an already-running task cannot renew its deadline.
      const reactions: ReactionDelivery[] = [];
      for (const item of inbox.reactions) {
        if (item.task.status !== 'queued') { reactions.push(item); continue; }
        try { reactions.push(await this.request<ReactionDelivery>(`/reactions/${encodeURIComponent(item.task.id)}/claim`, {}, controller.signal)); }
        catch (error) { if (!(error instanceof GameApiError) || error.status !== 409) throw error; }
      }
      const received = { ...inbox, reactions };
      return { ...received, reason: reason(received), cursor };
    };
    try {
      latest = await snapshot();
      const result = (inbox: AgentInbox) => turnOnly ? { ...inbox, reason: reason(inbox), cursor } : deliver(inbox);
      if (reason(latest) !== 'idle') return await result(latest);
      while (Date.now() < end && !controller.signal.aborted) {
        let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
        try {
          reader = await this.openEvents(sessionId, cursor, controller.signal);
          const decoder = new TextDecoder(); let buffer = '';
          while (!controller.signal.aborted) {
            const chunk = await reader.read(); if (chunk.done) break;
            buffer += decoder.decode(chunk.value, { stream: true }).replace(/\r\n/g, '\n');
            let boundary: number;
            let changed = false;
            while ((boundary = buffer.indexOf('\n\n')) >= 0) {
              const frame = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
              const id = frame.split('\n').find(line => line.startsWith('id:'))?.slice(3).trim();
              if (id && Number.isInteger(Number(id)) && Number(id) > cursor) { cursor = Number(id); changed = true; }
              if (frame.includes('event: completed') || frame.includes('event: cancelled')) changed = true;
            }
            if (changed) {
              latest = await snapshot();
              if (reason(latest) !== 'idle') return await result(latest);
            }
          }
        } catch (error) {
          if (error instanceof GameApiError || controller.signal.aborted) throw error;
          // A reconnect always re-reads authoritative state before resuming the event cursor.
        } finally { await reader?.cancel().catch(() => {}); }
        if (!controller.signal.aborted) {
          await new Promise<void>(resolve => { const retry = setTimeout(done, Math.min(500, Math.max(0, end - Date.now()))); function done() { clearTimeout(retry); controller.signal.removeEventListener('abort', done); resolve(); } controller.signal.addEventListener('abort', done, { once: true }); });
          if (controller.signal.aborted || Date.now() >= end) break;
          latest = await snapshot();
          if (reason(latest) !== 'idle') return await result(latest);
        }
      }
    } catch (error) { if (!controller.signal.aborted || signal?.aborted) throw error; }
    finally { clearTimeout(timer); controller.abort(); signal?.removeEventListener('abort', cancel); }
    // No extra network operation after the deadline. The next wait starts with a fresh snapshot.
    if (signal?.aborted) throw signal.reason ?? new Error('Wait cancelled');
    if (!latest) throw new Error('Timed out before receiving an authorized observation');
    return { ...latest, reason: reason(latest), cursor };
  }
}
