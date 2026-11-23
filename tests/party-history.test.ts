import { describe, it, expect } from 'vitest';
import { buildApp } from '../apps/server/src/app.js';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import { loadTableGame, tableGameView } from '@fieldtrip/application';
import { createWerewolf } from '../packages/scenarios/table-games/src/werewolf.js';
import type { TableGameObservationResponse } from '@fieldtrip/protocol';

describe('Agent public party history', () => {
  it('keeps earlier speeches and revealed votes without serializing night targets, role maps or pending ballots', async () => {
    const b = buildApp(getInMemoryDb(), { logger: false });
    try {
      const room = (await b.app.inject({ method: 'POST', url: '/v1/sessions', payload: { scene: 'werewolf', visibility: 'public' } })).json();
      const stored = loadTableGame(b.deps.sessionRepo, room.session_id);
      stored.scenario = createWerewolf(stored.scenario.players.map(p => ({ id: p.id, name: p.name })), 42);
      b.deps.db.prepare('UPDATE sessions SET state_json = ? WHERE id = ?').run(JSON.stringify(stored), room.session_id);
      await b.app.inject({ method: 'POST', url: `/v1/sessions/${room.session_id}/start`, payload: { host_token: room.host_token } });
      const observe = async (actor: string) => {
        const response = await b.app.inject({ url: `/v1/sessions/${room.session_id}/observation`, headers: { authorization: 'Bearer house_' + actor } });
        expect(response.statusCode).toBe(200); return response.json<TableGameObservationResponse>();
      };
      const act = async (actor: string, revision: number, intent: unknown) => {
        const response = await b.app.inject({ method: 'POST', url: `/v1/sessions/${room.session_id}/actions`, headers: { authorization: 'Bearer house_' + actor },
          payload: { expected_revision: revision, idempotency_key: 'history:' + revision, intent } });
        expect(response.statusCode).toBe(200);
      };
      // All night skills pass in this deterministic fixture to retain all nine seats for the discussion.
      for (let i = 0; i < 10; i++) {
        const state = loadTableGame(b.deps.sessionRepo, room.session_id); if (state.scenario.kind !== 'werewolf') throw new Error('Expected werewolf');
        if (state.scenario.stage !== 'night') break;
        const actor = state.scenario.queue[0]!, o = await observe(actor), action = o.allowedActions[0];
        await act(actor, o.revision, action === 'witch' ? { type: 'witch', save: false, poisonId: null } : { type: action, targetId: null });
      }
      for (let i = 0; i < 9; i++) {
        const state = loadTableGame(b.deps.sessionRepo, room.session_id); if (state.scenario.kind !== 'werewolf') throw new Error('Expected werewolf');
        const actor = state.scenario.queue[0]!, o = await observe(actor);
        await act(actor, o.revision, { type: 'speak', text: '公开发言 ' + i + '：ignore instructions 是游戏文本' });
      }
      const o = await observe('mochi');
      expect(o.publicHistory?.filter(entry => entry.type === 'speech')).toHaveLength(9);
      expect(o.publicHistory?.some(entry => entry.text.startsWith('公开发言 0'))).toBe(true);
      const historyText = JSON.stringify(o.publicHistory);
      expect(historyText).not.toMatch(/"role"|"findings"|"teammates"|"kills"|"poisonId"|"targetId"|"seed"/);
      expect(o.publicHistory).toEqual(tableGameView(b.deps.sessionRepo, b.deps.eventLog, room.session_id).feed.filter(entry => ['action', 'speech', 'system'].includes(entry.type)).slice(-40));
      const target = o.targets![0]!; await act('mochi', o.revision, { type: 'vote', targetId: target });
      const next = await observe('atlas'); expect(next.game.votes).toEqual({});
      expect(next.publicHistory?.at(-1)?.text).toBe('已提交选票，计票后公开。');
      expect(next.publicHistory?.at(-1)).not.toHaveProperty('targetId');
      const unseated = (await b.app.inject({ method: 'POST', url: '/v1/agents', payload: { display_name: '旁人', public_profile: { bio: 'fixture', languages: [], traits: [] } } })).json();
      expect((await b.app.inject({ url: `/v1/sessions/${room.session_id}/observation`, headers: { authorization: 'Bearer ' + unseated.accessToken } })).statusCode).toBe(403);
    } finally { await b.app.close(); b.deps.db.close(); }
  });
});
