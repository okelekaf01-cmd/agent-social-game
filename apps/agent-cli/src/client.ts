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
export class GameApiError extends Error {
  constructor(public readonly status: number, public readonly body: unknown) {
    super(`Game API returned HTTP ${status}`);
  }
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
        if (!response.ok) throw new GameApiError(response.status, value);
        return value as T;
      } catch (error) {
        if (requestSignal.aborted || error instanceof GameApiError) throw error;
        const code = (error as { cause?: { code?: string } }).cause?.code;
        // EADDRINUSE fails before a connection exists. A reset after sending a mutation
        // is ambiguous: leave it to the durable request journal, never invent a new key.
        if (attempt >= 2 || body !== undefined && code !== 'EADDRINUSE') {
          throw new Error(`Game connection failed${code ? ' (' + code + ')' : ''}. Retry the same request without changing its key.`, { cause: error });
        }
        await new Promise<void>((resolve, reject) => {
          const abort = () => { clearTimeout(timer); reject(requestSignal.reason); };
          const timer = setTimeout(() => { requestSignal.removeEventListener('abort', abort); resolve(); }, 100 * (attempt + 1));
          requestSignal.addEventListener('abort', abort, { once: true });
          if (requestSignal.aborted) { requestSignal.removeEventListener('abort', abort); abort(); }
        });
      }
    }
  }
  async inbox(sessionId: string, signal?: AbortSignal): Promise<AgentInbox> {
    const [observation, deliveries] = await Promise.all([
      this.request<AgentObservation>(`/sessions/${encodeURIComponent(sessionId)}/observation`, undefined, signal),
      this.request<ReactionDelivery[]>('/agents/me/reactions', undefined, signal),
    ]);
    return { observation, reactions: deliveries.filter(d => d.task.session_id === sessionId) };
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
  async wait(sessionId: string, after = -1, timeoutMs = 30_000, signal?: AbortSignal): Promise<WaitResult> {
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1) throw new Error('Wait timeout must be positive');
    const controller = new AbortController(), end = Date.now() + timeoutMs;
    const cancel = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const path = `/sessions/${encodeURIComponent(sessionId)}/events`;
    let cursor = after, latest: AgentInbox | undefined;
    const reason = (inbox: AgentInbox): WaitResult['reason'] => {
      if (inbox.observation.status === 'cancelled') return 'completed';
      if (inbox.observation.isYourTurn) return 'turn';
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
      latest = await this.inbox(sessionId, controller.signal);
      if (reason(latest) !== 'idle') return await deliver(latest);
      while (Date.now() < end && !controller.signal.aborted) {
        let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
        try {
          const response = await this.transport(this.base + path, {
            headers: { Authorization: `Bearer ${this.token}`, 'Last-Event-ID': String(cursor) }, signal: controller.signal,
          });
          if (!response.ok) throw new GameApiError(response.status, await response.json());
          if (!response.body) throw new Error('Game event stream has no body');
          reader = response.body.getReader();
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
              if (frame.includes('event: completed')) changed = true;
            }
            if (changed) {
              latest = await this.inbox(sessionId, controller.signal);
              const why = reason(latest); if (why !== 'idle') return await deliver(latest);
            }
          }
        } catch (error) {
          if (error instanceof GameApiError || controller.signal.aborted) throw error;
          // A reconnect always re-reads authoritative state before resuming the event cursor.
        } finally { await reader?.cancel().catch(() => {}); }
        if (!controller.signal.aborted) {
          await new Promise<void>(resolve => { const retry = setTimeout(done, Math.min(500, Math.max(0, end - Date.now()))); function done() { clearTimeout(retry); controller.signal.removeEventListener('abort', done); resolve(); } controller.signal.addEventListener('abort', done, { once: true }); });
          if (controller.signal.aborted || Date.now() >= end) break;
          latest = await this.inbox(sessionId, controller.signal);
          const why = reason(latest); if (why !== 'idle') return await deliver(latest);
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
