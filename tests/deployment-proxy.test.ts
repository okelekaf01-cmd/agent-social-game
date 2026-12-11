import { afterEach, describe, expect, it, vi } from "vitest";
import { getInMemoryDb } from "@fieldtrip/infrastructure";
import { buildApp } from "../apps/server/src/app.js";
import { loadConfig } from "../apps/server/src/config.js";

const origin = "https://tavern.example";
const profile = "/v1/player/profile";
const forwarded = {
  host: "tavern.example",
  "x-forwarded-host": "tavern.example",
  "x-forwarded-proto": "https",
  "x-forwarded-for": "192.0.2.10",
  origin,
};
const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  while (cleanup.length) await cleanup.pop()!();
});

function createProxyFixture() {
  const db = getInMemoryDb();
  const { app } = buildApp(db, { logger: false, trustedProxyIps: ["127.0.0.1"], publicWebOrigin: origin });
  cleanup.push(async () => { await app.close(); db.close(); });
  return app;
}

describe("public edge configuration", () => {
  it("requires explicit proxy IPs and a canonical HTTPS origin", () => {
    vi.stubEnv("TRUSTED_PROXY_IPS", "127.0.0.1, ::1");
    vi.stubEnv("PUBLIC_WEB_ORIGIN", origin);
    expect(loadConfig()).toMatchObject({ trustedProxyIps: ["127.0.0.1", "::1"], publicWebOrigin: origin });
    vi.stubEnv("TRUSTED_PROXY_IPS", "0.0.0.0/0");
    expect(loadConfig).toThrow(/TRUSTED_PROXY_IPS/);
    vi.stubEnv("TRUSTED_PROXY_IPS", "");
    vi.stubEnv("PUBLIC_WEB_ORIGIN", origin + "/path");
    expect(loadConfig).toThrow(/PUBLIC_WEB_ORIGIN/);
  });

  it("sets Secure on profile and account cookies only when HTTPS comes from the trusted proxy", async () => {
    const app = createProxyFixture();
    const proxied = await app.inject({ method: "POST", url: profile, headers: forwarded, remoteAddress: "127.0.0.1" });
    expect(proxied.statusCode).toBe(200);
    const cookie = proxied.cookies[0]!;
    expect(cookie).toMatchObject({ name: "tavern_player", path: "/v1/player", secure: true, httpOnly: true });
    const account = await app.inject({
      method: "POST", url: "/v1/player/account/register", remoteAddress: "127.0.0.1",
      headers: { ...forwarded, cookie: cookie.name + "=" + cookie.value },
      payload: { username: "proxy_owner", password: "local-test-password", display_name: "Proxy owner" },
    });
    expect(account.statusCode).toBe(200);
    expect(account.cookies[0]).toMatchObject({ secure: true });
    const direct = await app.inject({ method: "POST", url: profile, headers: forwarded, remoteAddress: "198.51.100.17" });
    expect(direct.statusCode).toBe(200);
    expect(direct.cookies[0]?.secure).toBeFalsy();
  });

  it("rejects cross-site owner writes even when Host and X-Forwarded-Host match the foreign origin", async () => {
    const app = createProxyFixture();
    const foreign = await app.inject({
      method: "POST", url: profile, remoteAddress: "127.0.0.1",
      headers: { ...forwarded, host: "foreign.example", "x-forwarded-host": "foreign.example", origin: "https://foreign.example" },
    });
    expect(foreign.statusCode).toBe(403);
    expect(foreign.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("keeps separate trusted client rate limits and ignores forwarding claims from direct clients", async () => {
    const app = createProxyFixture();
    const login = (remoteAddress: string, forwardedFor: string) => app.inject({
      method: "POST", url: "/v1/player/account/login", remoteAddress,
      headers: { ...forwarded, "x-forwarded-for": forwardedFor },
      payload: { username: "missing", password: "unmatched" },
    });
    for (let i = 0; i < 12; i++) expect((await login("127.0.0.1", "192.0.2.10")).statusCode).toBe(401);
    expect((await login("127.0.0.1", "192.0.2.10")).statusCode).toBe(429);
    expect((await login("127.0.0.1", "192.0.2.11")).statusCode).toBe(401);
    for (let i = 0; i < 12; i++) expect((await login("198.51.100.17", "192.0.2." + (20 + i))).statusCode).toBe(401);
    expect((await login("198.51.100.17", "192.0.2.99")).statusCode).toBe(429);
  });
});
