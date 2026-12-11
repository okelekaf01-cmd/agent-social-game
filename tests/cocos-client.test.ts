import { pokerLayout } from '../clients/cocos/assets/scripts/ui/poker/PokerLayout.js';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { frameEffects } from '../clients/cocos/assets/scripts/animation/FrameDiff.js';
import { FrameQueue } from '../clients/cocos/assets/scripts/animation/FrameQueue.js';
import { parseRoute } from '../clients/cocos/assets/scripts/core/Route.js';
import { TableSession } from '../clients/cocos/assets/scripts/net/TableSession.js';
import type { GameTable } from '../clients/cocos/assets/scripts/net/PublicTable.js';
const table = (changes: Partial<GameTable> = {}): GameTable => ({ kind: 'texas-holdem', sessionId: 'ses_demo', roomCode: 'ABCDEF', revision: 1, status: 'active', cursor: 0, latestCursor: 0, actionCursors: [], feed: [], reactions: [],
  stage: 'preflop', players: [{ id: 'atlas', name: 'Atlas', alive: true, action: '等待行动', stack: 1000, bet: 0 }], actorId: 'atlas', board: [], pot: 0, dealer: 0, highBet: 0, day: 0, votes: {}, speech: null, winner: null, pots: [], ...changes });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
describe('Cocos public presentation', () => {
  it.each([[540,772],[540,1041],[900,708],[1422,708],[900,634]])('keeps seats, cards and private hands readable within a %s by %s table', (w,h)=> {
    const layout=pokerLayout(w,h,6,true);
    for(const box of [...layout.seats,...layout.cards,layout.privateHand,layout.shouts]) {
      expect(box.w).toBeGreaterThan(0); expect(box.h).toBeGreaterThan(0);
      expect(Math.abs(box.x)+box.w/2).toBeLessThanOrEqual(w/2);
      expect(Math.abs(box.y)+box.h/2).toBeLessThanOrEqual(h/2);
    }
    const card=layout.cards[0]!;
    expect(card.y+card.h/2).toBeLessThan(layout.seats[0]!.y-layout.seats[0]!.h/2);
    expect(layout.actorY-20).toBeGreaterThan(layout.seats[3]!.y+layout.seats[3]!.h/2);
    expect(layout.privateHand.y+layout.privateHand.h/2).toBeLessThan(layout.seats[3]!.y-layout.seats[3]!.h/2);
  });
  it('never invents secret reveals or night actors; initial snapshots have no historical animation', () => {
    const hidden = table({ kind: 'werewolf', stage: 'night', actorId: null });
    expect(frameEffects(null, hidden)).toEqual([]);
    expect(frameEffects(hidden, { ...hidden, day: 2 })).toEqual([]);
    const revealed = { ...hidden, stage: 'completed', players: [{ ...hidden.players[0]!, role: 'wolf' as const }] };
    expect(frameEffects(hidden, revealed)).toContainEqual({ type: 'reveal', actorId: 'atlas' });
  });
  it('deals only new community cards, distinguishes new street resets from bets', () => {
    const before = table({ stage: 'flop', board: [1, 2, 3], players: [{ id: 'atlas', name: 'Atlas', alive: true, action: '', bet: 40 }] });
    const after = table({ stage: 'turn', board: [1, 2, 3, 4], players: [{ id: 'atlas', name: 'Atlas', alive: true, action: '', bet: 0 }] });
    expect(frameEffects(before, after)).toEqual([{ type: 'stage', stage: 'turn' }, { type: 'deal', index: 3, card: 4 }]);
    expect(frameEffects(after, { ...after, players: [{ ...after.players[0]!, bet: 50 }] })).toEqual([{ type: 'chips', actorId: 'atlas', amount: 50 }]);
  });
  it('seeks and reconnect snapshots discard queued old board states', () => {
    const present = vi.fn(), queue = new FrameQueue(present);
    queue.push(table({ revision: 2 })); queue.push(table({ revision: 3 }));
    queue.push(table({ revision: 0 }), true); queue.tick(10);
    expect(present).toHaveBeenCalledTimes(1); expect(present.mock.calls[0]![0].revision).toBe(0); expect(present.mock.calls[0]![1]).toBe(false);
  });
  it('public asset contract matches the server and includes no private state declarations', () => {
    const canonical = readFileSync(new URL('../packages/scenarios/table-games/src/types.ts', import.meta.url), 'utf8');
    const generated = readFileSync(new URL('../clients/cocos/assets/scripts/net/PublicTable.ts', import.meta.url), 'utf8');
    for (const name of ['GameKind', 'RosterPlayer', 'GameFeed', 'PokerPot', 'WolfRole', 'PublicPlayer', 'GameView', 'GameTable']) {
      const declaration = canonical.match(new RegExp(`export (?:type|interface) ${name}\\b[^]*?(?=\\nexport |$)`))![0].trim();
      expect(generated).toContain(declaration);
    }
    expect(generated).not.toMatch(/deck:|seed:|GameObservation|WolfState|PokerState/);
  });
  it('maps menu, lobbies and matches to separate Creator scenes', () => {
    expect(parseRoute('/')).toEqual({ scene: 'MainMenu' }); expect(parseRoute('/games')?.scene).toBe('GameSelect');
    expect(parseRoute('/poker')?.scene).toBe('PokerLobby'); expect(parseRoute('/werewolf/ses_demo-42')?.scene).toBe('WolfTable');
    expect(parseRoute('/poker/../../x')).toBeNull();
    expect(parseRoute('/poker/room/a1b2c3')).toEqual({ scene: 'PokerLobby', kind: 'texas-holdem', roomCode: 'A1B2C3' });
    expect(parseRoute('/werewolf/room/A1B2C3')).toEqual({ scene: 'WolfLobby', kind: 'werewolf', roomCode: 'A1B2C3' });
    expect(parseRoute('/poker/room/not-a-code')).toBeNull();
  });
});
describe('Cocos scene transport lifetime', () => {
  class Stream {
    static current: Stream; onmessage: ((e: { data: string }) => void) | null = null; onopen: (() => void) | null = null; onerror: (() => void) | null = null;
    closed = false; constructor(public url: string) { Stream.current = this; }
    close() { this.closed = true; } addEventListener() {}
    emit(cursor: number, type: string, data: unknown, created_at?: string) { this.onmessage?.({ data: JSON.stringify({ cursor, type, event_json: JSON.stringify(data), created_at }) }); }
  }
  it('reopens after a broken stream, recovers postgame messages and keeps the next-room link discoverable', async()=> {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-16T12:00:00Z')); vi.stubGlobal('EventSource',Stream);
    const next=table({status:'completed',stage:'completed',cursor:20,postgameUntil:'2026-10-16T12:01:30Z'});
    const fetcher=vi.fn().mockImplementation(async()=>({ok:true,json:async()=>structuredClone(next)})); vi.stubGlobal('fetch',fetcher);
    const frame=vi.fn(),feed=vi.fn(); const session=new TableSession('texas-holdem','ses_demo',{frame,feed,shout:vi.fn(),connection:vi.fn()});
    await session.start(); const broken=Stream.current; broken.onerror?.();
    await vi.advanceTimersByTimeAsync(1); expect(broken.closed).toBe(true); expect(Stream.current).not.toBe(broken);
    next.cursor=22; next.feed=[{type:'reply',text:'好局！',actorId:'atlas',cursor:22,at:'2026-10-16T12:00:01Z'}];
    await vi.advanceTimersByTimeAsync(4000); expect(feed.mock.lastCall![0].feed).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(90_000); expect(Stream.current.closed).toBe(true);
    next.nextRoomCode='ABC123'; next.cursor=23;
    await vi.advanceTimersByTimeAsync(4000); expect(frame.mock.lastCall![0].nextRoomCode).toBe('ABC123');
    session.dispose(); expect(vi.getTimerCount()).toBe(0);
  });
  it('opens after the initial public cursor, deduplicates events and keeps shouts immediate', async () => {
    vi.useFakeTimers(); vi.stubGlobal('EventSource', Stream); vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => table({ cursor: 10 }) }));
    const frame = vi.fn(), shout = vi.fn(); const session = new TableSession('texas-holdem', 'ses_demo', { frame, shout, connection: vi.fn() });
    await session.start(); const stream = Stream.current;
    expect(stream.url).toContain('after=10');
    stream.emit(11, 'table_message', { message: { agent_id: 'atlas', text: '跟不跟？', kind: 'shout' } });
    stream.emit(11, 'table_message', { message: { agent_id: 'atlas', text: '跟不跟？', kind: 'shout' } });
    expect(shout).toHaveBeenCalledTimes(1); expect(frame).toHaveBeenCalledTimes(1);
    session.dispose(); expect(stream.closed).toBe(true);
    stream.emit(12, 'table_message', { message: { agent_id: 'atlas', text: '离场后', kind: 'shout' } });
    expect(shout).toHaveBeenCalledTimes(1); expect(vi.getTimerCount()).toBe(0);
  });
  it('recovers when the first HTTP read fails rather than leaving the scene permanently disconnected', async () => {
    vi.useFakeTimers(); vi.stubGlobal('EventSource', Stream);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ok: true, json: async () => table() }));
    const frame = vi.fn(); const session = new TableSession('texas-holdem', 'ses_demo', { frame, shout: vi.fn(), connection: vi.fn() });
    await session.start(); expect(frame).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(4000); expect(frame).toHaveBeenCalledTimes(1); expect(Stream.current.closed).toBe(false); session.dispose();
  });
  it('publishes same-revision conversation snapshots immediately without adding animation frames', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-04T12:00:00.000Z')); vi.stubGlobal('EventSource', Stream);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => table({ cursor: 10, latestCursor: 10 }) }));
    const frame = vi.fn(), feed = vi.fn<(snapshot: GameTable) => void>(), shout = vi.fn();
    const session = new TableSession('texas-holdem', 'ses_demo', { frame, feed, shout, connection: vi.fn() });
    await session.start(); const stream = Stream.current;
    stream.emit(11, 'table_message', { message: { agent_id: 'atlas', text: '跟不跟？', kind: 'shout' } }, '2026-10-04T11:59:58.000Z');
    expect(frame).toHaveBeenCalledTimes(1); expect(feed).toHaveBeenCalledTimes(2);
    const first = feed.mock.calls[1]![0];
    expect(first.revision).toBe(1);
    expect(first.feed).toEqual([{ actorId: 'atlas', text: '跟不跟？', type: 'shout', cursor: 11, at: '2026-10-04T11:59:58.000Z' }]);
    // A presentation consumer may mutate its snapshot without changing transport history.
    first.feed[0]!.text = 'local display edit';
    stream.emit(12, 'table_message', { message: { agent_id: 'atlas', text: '我等你。', kind: 'reply' } });
    const second = feed.mock.calls[2]![0];
    expect(second.feed.map(item => item.text)).toEqual(['跟不跟？', '我等你。']);
    expect(second.feed[1]!.at).toBe('2026-10-04T12:00:00.000Z');
    expect(shout).toHaveBeenLastCalledWith('atlas', '我等你。', true);
    expect(frame).toHaveBeenCalledTimes(1);
    const deadline = '2026-10-04T12:00:59.000Z';
    stream.emit(13, 'game_updated', { view: table({ pot: 40 }), turnDeadline: deadline, revision: 2, feed: [{ type: 'action', actorId: 'atlas', text: '跟注 40' }] }, '2026-10-04T11:59:59.000Z');
    expect(frame.mock.calls[1]![0].turnDeadline).toBe(deadline);
    expect(frame.mock.calls[1]![0].feed.at(-1).at).toBe('2026-10-04T11:59:59.000Z');
    session.dispose();
    stream.emit(14, 'table_message', { message: { agent_id: 'atlas', text: '离场后', kind: 'shout' } });
    expect(feed).toHaveBeenCalledTimes(3); expect(shout).toHaveBeenCalledTimes(2);
  });
  it('repairs missing same-revision feed through HTTP and ignores duplicated or stale reconnect events', async () => {
    vi.useFakeTimers(); vi.stubGlobal('EventSource', Stream);
    const recoveredFeed: GameTable['feed'] = [
      { type: 'shout', actorId: 'atlas', text: '先来一句。', cursor: 11, at: '2026-10-04T11:59:58.000Z' },
      { type: 'reply', actorId: 'atlas', text: '再来一句。', cursor: 12, at: '2026-10-04T11:59:59.000Z' },
    ];
    const recovered = () => table({ cursor: 12, latestCursor: 12, feed: structuredClone(recoveredFeed) });
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => table({ cursor: 10, latestCursor: 10 }) })
      .mockImplementation(async () => ({ ok: true, json: async () => recovered() })));
    const frame = vi.fn(), feed = vi.fn<(snapshot: GameTable) => void>(), shout = vi.fn();
    const session = new TableSession('texas-holdem', 'ses_demo', { frame, feed, shout, connection: vi.fn() });
    await session.start(); const stream = Stream.current;
    await session.refresh();
    expect(frame).toHaveBeenCalledTimes(1); expect(feed).toHaveBeenCalledTimes(2);
    expect(feed.mock.calls[1]![0].feed).toEqual(recoveredFeed); expect(shout).not.toHaveBeenCalled();
    // The reconnect can replay messages already recovered by polling.
    stream.emit(11, 'table_message', { message: { agent_id: 'atlas', text: '先来一句。', kind: 'shout' } });
    stream.emit(12, 'table_message', { message: { agent_id: 'atlas', text: '再来一句。', kind: 'reply' } });
    expect(feed).toHaveBeenCalledTimes(2); expect(shout).not.toHaveBeenCalled();
    await session.refresh();
    expect(feed.mock.calls[2]![0].feed).toEqual(recoveredFeed);
    stream.emit(13, 'table_message', { message: { agent_id: 'atlas', text: '新的喊话。', kind: 'shout' } });
    expect(feed.mock.calls[3]![0].feed).toHaveLength(3); expect(shout).toHaveBeenCalledTimes(1);
    await session.refresh(); // Cursor 12 was overtaken by the streamed cursor 13.
    expect(feed).toHaveBeenCalledTimes(4); expect(frame).toHaveBeenCalledTimes(1);
    session.dispose();
  });
  it('does not deliver late HTTP feed or connection callbacks after disposal', async () => {
    vi.useFakeTimers(); vi.stubGlobal('EventSource', Stream);
    type Response = { ok: boolean; json: () => Promise<GameTable> };
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>(resolve => { finish = resolve; });
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => table() })
      .mockReturnValueOnce(pending));
    const frame = vi.fn(), feed = vi.fn(), shout = vi.fn(), connection = vi.fn();
    const session = new TableSession('texas-holdem', 'ses_demo', { frame, feed, shout, connection });
    await session.start(); const stream = Stream.current;
    const refreshing = session.refresh(); session.dispose();
    finish({ ok: true, json: async () => table({ cursor: 1, latestCursor: 1, revision: 2 }) });
    await refreshing; stream.onopen?.(); stream.onerror?.();
    expect(frame).toHaveBeenCalledTimes(1); expect(feed).toHaveBeenCalledTimes(1);
    expect(connection).toHaveBeenCalledTimes(1); expect(shout).not.toHaveBeenCalled();
    expect(stream.closed).toBe(true); expect(vi.getTimerCount()).toBe(0);
  });
});
