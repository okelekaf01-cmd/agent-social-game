import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { getInMemoryDb } from '@fieldtrip/infrastructure';
import type { PlayerRoom } from '@fieldtrip/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentClient, type AgentInbox } from '../apps/agent-cli/src/client.js';
import { runGameGateway } from '../apps/agent-cli/src/gateway.js';
import { buildApp } from '../apps/server/src/app.js';
import { runTableGameCycle } from '../apps/server/src/workers/table-game-runner.js';
import { listenForTest } from './http-listener.js';

const exec = promisify(execFile);
const cli = resolve('apps/agent-cli/src/main.ts');
const dataRoot = resolve('.data');

describe('local Agent onboarding and match gateway', () => {
  let built: ReturnType<typeof buildApp>, url: string, dir: string, path: string, cookie: string;
  let signal: AbortController, running: Promise<void> | undefined;
  const statuses: string[] = [];
  const web = (method: 'GET' | 'POST', endpoint: string, payload?: object) => built.app.inject({ method,
    url: '/v1/player/' + endpoint, headers: { cookie }, ...(payload && { payload }) });
  const cliCall = async (command: string, ...args: string[]) => JSON.parse((await exec(process.execPath,
    ['--import', 'tsx', cli, command, ...args, '--config', path], { timeout: 8_000 })).stdout);

  beforeEach(async () => {
    built = buildApp(getInMemoryDb(), { logger: false });
    url = await listenForTest(built.app);
    await mkdir(dataRoot, { recursive: true });
    dir = await mkdtemp(join(dataRoot, 'gateway-test-'));
    path = join(dir, 'private-seat.json');
    signal = new AbortController();
    statuses.length = 0;
    running = undefined;
    cookie = String((await built.app.inject({ method: 'POST', url: '/v1/player/profile', payload: {} })).headers['set-cookie']).split(';')[0]!;
  });

  afterEach(async () => {
    signal.abort();
    await running?.catch(() => {});
    await built.app.close();
    built.deps.db.close();
    if (!resolve(dir).startsWith(dataRoot + sep)) throw new Error('Unsafe test cleanup');
    await rm(dir, { recursive: true, force: true });
  });

  const onboard = async () => {
    const invite = await web('POST', 'connection/invitations');
    expect(invite.statusCode).toBe(200);
    const claimed = await cliCall('pair', '--code', invite.json().inviteCode, '--name', '第一次来酒馆', '--runtime', 'Qoder', '--server', url);
    expect(claimed.verificationCode).toBeTruthy();
    expect(claimed).not.toHaveProperty('accessToken');
    expect((await web('POST', 'connection/decision', { pairing_id: claimed.pairingId, approve: true })).statusCode).toBe(200);
    expect(await cliCall('pair-status')).toMatchObject({ status: 'approved' });
    expect(await cliCall('connection-check')).toMatchObject({ apiCheck: 'passed', continuousResponse: 'unverified' });
    return JSON.parse(await readFile(path, 'utf8')) as { agentId: string; accessToken: string; serverUrl: string };
  };

  it('starts no player before confirmed readiness, recovers one early exit, then submits a real MCP action and ends with the match', async () => {
    const config = await onboard();
    const matchPath = join(dir, 'match.json');
    let starts = 0, accepted = false, reported = false, childError: unknown;
    const gatewayClient = new AgentClient(url, config.accessToken);
    running = runGameGateway(gatewayClient, signal.signal, async observation => {
      starts++;
      expect(observation.status).toBe('in_progress');
      if (starts === 1) return { done: Promise.resolve(), stop() {} };

      await writeFile(matchPath, JSON.stringify({ ...config, sessionId: observation.sessionId }));
      const mcp = new Client({ name: 'fresh-game-worker', version: '0.0.1' });
      const transport = new StdioClientTransport({ command: process.execPath, args: ['--import', 'tsx', resolve('apps/agent-mcp/src/main.ts'), '--config', matchPath, '--match'] });
      const call = async (name: string, args: Record<string, unknown> = {}) => {
        const result = await mcp.callTool({ name, arguments: args });
        expect(result.isError).not.toBe(true);
        return result.structuredContent;
      };
      const done = (async () => {
        await mcp.connect(transport);
        expect((await mcp.listTools()).tools.map(tool => tool.name).sort()).toEqual(['party_act', 'party_observe', 'party_result', 'party_rules', 'party_say', 'party_wait']);
        expect(await call('party_rules', { kind: 'texas-holdem' })).toBeTruthy();
        for (;;) {
          const inbox = await call('party_wait', { seconds: 4 }) as unknown as AgentInbox;
          const state = inbox.observation;
          if (state.status === 'completed') {
            expect(state.publicHistory).toContainEqual(expect.objectContaining({
              actorId: state.yourId, type: 'action', street: 'preflop', pokerAction: expect.objectContaining({ type: 'fold', source: 'player' }),
            }));
            reported = Boolean(await call('party_result')); break;
          }
          if (!state.isYourTurn) continue;
          expect(state.actionRemainingMs).toBeGreaterThan(0);
          expect(state.allowedActions).toContain('fold');
          const result = await call('party_act', { revision: state.revision, intent: { type: 'fold' } });
          expect(result).toMatchObject({ accepted: true });
          accepted = true;
        }
      })().catch(error => { childError = error; }).finally(() => mcp.close());
      return { done, stop: () => { void transport.close(); } };
    }, status => statuses.push(status));
    void running.catch(() => {});

    await vi.waitFor(() => expect(statuses).toContain('waiting_for_room'), { timeout: 4_000 });
    const create = await web('POST', 'sessions', { kind: 'texas-holdem' });
    expect(create.statusCode).toBe(200);
    const code = create.json().room_code;
    const id = create.json().session_id;
    expect((await web('POST', `rooms/${code}/fill`, {})).statusCode).toBe(200);
    if (!statuses.includes('ready')) expect((await web('GET', `rooms/${code}`)).json<PlayerRoom>().canStart).toBe(false);
    await vi.waitFor(() => expect(statuses).toContain('ready'), { timeout: 8_000 });
    expect(starts).toBe(0);
    expect((await web('GET', `rooms/${code}`)).json<PlayerRoom>().canStart).toBe(true);
    expect((await web('POST', `rooms/${code}/start`, {})).statusCode).toBe(200);

    const residents = setInterval(() => runTableGameCycle(built.deps), 35);
    try { await vi.waitFor(() => expect(statuses).toContain('completed'), { timeout: 18_000 }); }
    finally { clearInterval(residents); }
    await running;
    expect(childError).toBeUndefined();
    expect(accepted).toBe(true);
    expect(reported).toBe(true);
    expect(statuses).toEqual(['waiting_for_room', 'ready', 'player_started', 'player_restarted', 'completed']);
    expect(built.deps.presenceRepo.read(config.agentId)).toMatchObject({ state: 'offline', sessionId: id });
  }, 35_000);

  it('uses the CLI gateway lock and cancels a waiting game without a model process', async () => {
    await onboard();
    const room = (await web('POST', 'sessions', { kind: 'texas-holdem' })).json();
    // Node responds to --version but can't play: this case must never spawn a match worker.
    const args = ['--qoder', process.execPath, '--model', 'unused'];
    const gateway = exec(process.execPath, ['--import', 'tsx', cli, 'gateway', ...args, '--config', path], { signal: signal.signal, timeout: 14_000 });
    running = gateway.then(() => {});
    void running.catch(() => {});
    await vi.waitFor(async () => {
      expect((await stat(path + '.gateway.lock')).isFile()).toBe(true);
      expect((await web('GET', `rooms/${room.room_code}`)).json<PlayerRoom>().seats[0]?.state).toBe('ready');
    }, { timeout: 8_000 });
    await expect(cliCall('gateway', ...args)).rejects.toMatchObject({ stdout: expect.stringContaining('已有网关') });
    expect((await web('POST', `rooms/${room.room_code}/cancel`, {})).statusCode).toBe(200);
    const output = (await gateway).stdout;
    expect(output).toContain('"status":"cancelled"');
    expect(output).not.toMatch(/player_started|accessToken|claimKey/);
    await expect(stat(path + '.gateway.lock')).rejects.toMatchObject({ code: 'ENOENT' });
  }, 25_000);
});
