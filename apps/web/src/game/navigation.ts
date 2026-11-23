import type { GameKind } from "../../../../packages/scenarios/table-games/src/types.js";

export type Navigate = (path: string) => void;
export type GameRoute =
  | { scene: "menu" }
  | { scene: "select" }
  | { scene: "lobby"; kind: GameKind }
  | { scene: "match"; kind: GameKind; sessionId: string };

export function gamePath(kind: GameKind, sessionId?: string): string {
  const base = kind === "texas-holdem" ? "/poker" : "/werewolf";
  return sessionId ? `${base}/${encodeURIComponent(sessionId)}` : base;
}

export function parseGameRoute(path: string): GameRoute | null {
  if (path === "/" || path === "/menu") return { scene: "menu" };
  if (path === "/games") return { scene: "select" };
  const match = path.match(/^\/(poker|werewolf)(?:\/([^/]+))?\/?$/);
  if (!match) return null;
  const kind = match[1] === "poker" ? "texas-holdem" : "werewolf";
  if (!match[2]) return { scene: "lobby", kind };
  try {
    const sessionId = decodeURIComponent(match[2]);
    if (!/^[a-zA-Z0-9_-]+$/.test(sessionId)) return null;
    return { scene: "match", kind, sessionId };
  } catch {
    return null;
  }
}
