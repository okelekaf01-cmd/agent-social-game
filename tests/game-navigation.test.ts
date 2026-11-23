import { describe, expect, it } from "vitest";
import { gamePath, parseGameRoute } from "../apps/web/src/game/navigation.js";

describe("game scene entry boundaries", () => {
  it("keeps menu, selection and game lobbies separate from match routes", () => {
    expect(parseGameRoute("/")).toEqual({ scene: "menu" });
    expect(parseGameRoute("/games")).toEqual({ scene: "select" });
    expect(parseGameRoute("/poker")).toEqual({ scene: "lobby", kind: "texas-holdem" });
    expect(parseGameRoute("/werewolf/")).toEqual({ scene: "lobby", kind: "werewolf" });
  });
  it("round trips refreshable room links for both games", () => {
    for (const kind of ["texas-holdem", "werewolf"] as const) {
      expect(parseGameRoute(gamePath(kind, "ses_123-456"))).toEqual({ scene: "match", kind, sessionId: "ses_123-456" });
    }
  });
  it("does not turn legacy, unknown or malformed URLs into a game scene", () => {
    for (const path of ["/train", "/table/ses_123", "/session/ses_123", "/missing", "/poker/a/b", "/werewolf/%", "/poker/a%2Fb", "/poker/%2e%2e"]) {
      expect(parseGameRoute(path)).toBeNull();
    }
  });
});
