import { director } from 'cc';
import { parseRoute, routePath } from './Route';
import type { Route } from './Route';
import type { GameKind } from '../net/PublicTable';
export interface Preferences { shouts: boolean; reducedMotion: boolean; largeText: boolean }
function read<T>(key: string, fallback: T): T { try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; } catch { return fallback; } }
export const preferences = read<Preferences>('tavern-settings', { shouts: true, reducedMotion: false, largeText: false });
let changing = false;
let pending: { route: Route; push: boolean } | null = null;
export function navigate(route: Route, push = true) {
  if (changing) { pending = { route, push }; return; }
  changing = true;
  if (push) history.pushState(null, '', routePath(route));
  director.loadScene(route.scene, error => {
    changing = false; if (error) console.error(error);
    const next = pending; pending = null; if (next) navigate(next.route, next.push);
  });
}
export function route(): Route { return parseRoute(location.pathname) || { scene: 'MainMenu' }; }
export function savePreferences() { localStorage.setItem('tavern-settings', JSON.stringify(preferences)); }
export function recent() { return read<{ kind: GameKind; sessionId: string } | null>('tavern-recent-match', null); }
export function remember(kind: GameKind, sessionId: string) { localStorage.setItem('tavern-recent-match', JSON.stringify({ kind, sessionId })); }
export function matchRoute(kind: GameKind, sessionId: string): Route { return { scene: kind === 'texas-holdem' ? 'PokerTable' : 'WolfTable', kind, sessionId }; }
export function lobbyRoute(kind: GameKind): Route { return { scene: kind === 'texas-holdem' ? 'PokerLobby' : 'WolfLobby', kind }; }
