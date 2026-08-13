import {
  type SessionRepo,
  type EventLog,
  type Clock,
} from "@fieldtrip/infrastructure";
import { handleTimeouts } from "@fieldtrip/application";

export function startTimeoutScanner(
  sessionRepo: SessionRepo,
  eventLog: EventLog,
  clock: Clock,
  intervalMs: number,
): () => void {
  const timer = setInterval(() => {
    try {
      const advanced = handleTimeouts(sessionRepo, eventLog, clock);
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
