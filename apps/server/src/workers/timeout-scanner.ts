import {
  type SessionRepo,
  type EventLog,
  type Clock,
  type EventRow,
} from "@fieldtrip/infrastructure";
import { handleTimeouts } from "@fieldtrip/application";

export function startTimeoutScanner(
  sessionRepo: SessionRepo,
  eventLog: EventLog,
  clock: Clock,
  intervalMs: number,
  publish: (sessionId: string, rows: EventRow[]) => void = () => {},
): () => void {
  const timer = setInterval(() => {
    try {
      const cursors = sessionRepo.findTimedOut(clock.nowISO()).map((row) => ({ id: row.id, cursor: eventLog.all(row.id).at(-1)?.cursor ?? -1 }));
      const advanced = handleTimeouts(sessionRepo, eventLog, clock);
      for (const item of cursors) publish(item.id, eventLog.queryAfter(item.id, item.cursor));
      if (advanced > 0) {
        console.log(`Timeout scanner advanced ${advanced} session(s).`);
      }
    } catch (err) {
      console.error("Timeout scanner error:", err);
    }
  }, intervalMs);

  // Allow the timer to not block process exit
  timer.unref();

  return () => clearInterval(timer);
}
