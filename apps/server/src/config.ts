import { isIP } from "node:net";

export interface AppConfig {
  port: number;
  host: string;
  dbPath: string;
  sessionDeadlineMs: number;
  timeoutScanIntervalMs: number;
  residentRunnerIntervalMs: number;
  enableInternalCompetition: boolean;
  enableOpenCompetition: boolean;
  trustedProxyIps: string[];
  publicWebOrigin?: string;
}

export function loadConfig(): AppConfig {
  const trustedProxyIps = (process.env.TRUSTED_PROXY_IPS ?? "").split(",").map(value => value.trim()).filter(Boolean);
  if (trustedProxyIps.some(value => !isIP(value))) {
    throw new Error("TRUSTED_PROXY_IPS must contain only comma-separated IP addresses.");
  }
  const publicWebOrigin = process.env.PUBLIC_WEB_ORIGIN?.trim();
  if (publicWebOrigin) {
    const url = new URL(publicWebOrigin);
    if (url.protocol !== "https:" || url.origin !== publicWebOrigin) {
      throw new Error("PUBLIC_WEB_ORIGIN must be an HTTPS origin without a trailing slash.");
    }
  }
  return {
    port: Number.parseInt(process.env.PORT ?? "3001", 10),
    host: process.env.HOST ?? "0.0.0.0",
    dbPath: process.env.DB_PATH ?? ".data/fieldtrip.sqlite",
    enableInternalCompetition: process.env.ENABLE_INTERNAL_COMPETITION === "1",
    enableOpenCompetition: !["0", "false"].includes(process.env.ENABLE_OPEN_COMPETITION?.trim().toLowerCase() ?? ""),
    trustedProxyIps,
    publicWebOrigin,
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
