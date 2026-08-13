import type { EventRow } from "@fieldtrip/infrastructure";

type EventListener = (event: EventRow) => void;

/**
 * In-memory pub/sub for SSE events.
 * Simple EventEmitter per session — listeners subscribe and receive
 * newly appended events in real time.
 */
export class EventBroker {
  private readonly channels = new Map<string, Set<EventListener>>();

  public subscribe(sessionId: string, listener: EventListener): () => void {
    let channel = this.channels.get(sessionId);
    if (!channel) {
      channel = new Set();
      this.channels.set(sessionId, channel);
    }
    channel.add(listener);
    return () => {
      channel?.delete(listener);
      if (channel !== undefined && channel.size === 0) {
        this.channels.delete(sessionId);
      }
    };
  }

  public publish(sessionId: string, events: EventRow[]): void {
    // Schedule asynchronously so the caller (DB transaction) is not blocked
    const channel = this.channels.get(sessionId);
    if (!channel || channel.size === 0) {
      return;
    }
    setImmediate(() => {
      for (const event of events) {
        for (const listener of channel) {
          try {
            listener(event);
          } catch {
            // Drop misbehaving listeners
          }
        }
      }
    });
  }

  public subscriberCount(sessionId: string): number {
    return this.channels.get(sessionId)?.size ?? 0;
  }
}
