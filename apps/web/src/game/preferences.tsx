import { createContext, useCallback, useContext, useState } from "react";
import type { ReactNode } from "react";
import type { GameKind } from "../../../../packages/scenarios/table-games/src/types.js";

export interface RecentMatch { kind: GameKind; sessionId: string }
interface Preferences { largeText: boolean; shouts: boolean; reducedMotion: boolean }
const defaults: Preferences = { largeText: false, shouts: true, reducedMotion: false };
function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private browsing can block storage. */ }
}
const Context = createContext<{
  settings: Preferences; update: (patch: Partial<Preferences>) => void;
  recent: RecentMatch | null; remember: (match: RecentMatch) => void;
} | null>(null);

export function GamePreferences({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Preferences>(() => ({ ...defaults, ...read("tavern-settings", defaults) }));
  const [recent, setRecent] = useState<RecentMatch | null>(() => {
    const saved = read<RecentMatch | null>("tavern-recent-match", null);
    return saved && (saved.kind === "texas-holdem" || saved.kind === "werewolf") && /^[a-zA-Z0-9_-]+$/.test(saved.sessionId) ? saved : null;
  });
  const remember = useCallback((match: RecentMatch) => { setRecent(match); write("tavern-recent-match", match); }, []);
  return <Context.Provider value={{ settings, recent, remember,
    update(patch) { setSettings(previous => { const next = { ...previous, ...patch }; write("tavern-settings", next); return next; }); },
  }}>{children}</Context.Provider>;
}

export function useGamePreferences() {
  const value = useContext(Context);
  if (!value) throw new Error("Game scenes require GamePreferences");
  return value;
}
