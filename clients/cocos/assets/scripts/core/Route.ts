import type { GameKind } from '../net/PublicTable.js';
export type SceneName = 'MainMenu' | 'GameSelect' | 'PokerLobby' | 'WolfLobby' | 'PokerTable' | 'WolfTable';
export interface Route { scene: SceneName; kind?: GameKind; sessionId?: string; roomCode?: string }
export function parseRoute(path: string): Route | null {
  if (path === '/' || path === '/menu') return { scene: 'MainMenu' };
  if (path === '/games') return { scene: 'GameSelect' };
  const room = /^\/(poker|werewolf)\/room\/([a-fA-F0-9]{6})\/?$/.exec(path);
  if (room) return { scene: room[1] === 'poker' ? 'PokerLobby' : 'WolfLobby', kind: room[1] === 'poker' ? 'texas-holdem' : 'werewolf', roomCode: room[2]!.toUpperCase() };
  const match = /^\/(poker|werewolf)(?:\/(ses_[a-zA-Z0-9-]+))?\/?$/.exec(path);
  if (!match) return null;
  const poker = match[1] === 'poker';
  return { scene: match[2] ? poker ? 'PokerTable' : 'WolfTable' : poker ? 'PokerLobby' : 'WolfLobby', kind: poker ? 'texas-holdem' : 'werewolf', sessionId: match[2] };
}
export function routePath(route: Route) {
  if (route.scene === 'MainMenu') return '/';
  if (route.scene === 'GameSelect') return '/games';
  if (route.roomCode) return `${route.kind === 'texas-holdem' ? '/poker' : '/werewolf'}/room/${route.roomCode}`;
  return `${route.kind === 'texas-holdem' ? '/poker' : '/werewolf'}${route.sessionId ? '/' + route.sessionId : ''}`;
}
