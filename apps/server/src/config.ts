import { systemClock } from "@fieldtrip/infrastructure";

export interface AppConfig {
  port: number;
  host: string;
  dbPath: string;
  sessionDeadlineMs: number;
  timeoutScanIntervalMs: number;
  residentRunnerIntervalMs: number;
}

export function loadConfig(): AppConfig {
  return {
    port: Number.parseInt(process.env.PORT ?? "3001", 10),
    host: process.env.HOST ?? "0.0.0.0",
    dbPath: process.env.DB_PATH ?? ".data/fieldtrip.sqlite",
    sessionDeadlineMs: Number.parseInt(
      process.env.SESSION_DEADLINE_MS ?? "600000",
      10,
    ),
    timeoutScanIntervalMs: Number.parseInt(
      process.env.TIMEOUT_SCAN_INTERVAL_MS ?? "5000",
      10,
    ),
    residentRunnerIntervalMs: Number.parseInt(
      process.env.RESIDENT_RUNNER_INTERVAL_MS ?? "1500",
      10,
    ),
  };
}
