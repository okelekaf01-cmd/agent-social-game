import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
const exec = promisify(execFile);

it('new CLI pairs through an old server guide without requiring new fields', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tavern-legacy-guide-'));
  let claims = 0;
  const server = createServer(async (request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    if (request.url === '/v1/agent-connection-guide') {
      response.end(JSON.stringify({ protocol: 'tavern-http-v1', pairing: ['existing instructions'] }));
      return;
    }
    claims++;
    let body = ''; for await (const chunk of request) body += chunk;
    response.end(JSON.stringify({ pairingId: 'legacy-pairing', agentId: 'legacy-agent', verificationCode: '123456', status: 'claimed', expiresAt: '2099-01-01T00:00:00.000Z' }));
  });
  try {
    await new Promise<void>(resolveListen => server.listen(process.env.TEST_LOW_PORTS === '1' ? randomInt(20000, 40000) : 0, '127.0.0.1', resolveListen));
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('No test server address');
    const result = await exec(process.execPath, ['--import', 'tsx', resolve('apps/agent-cli/src/main.ts'), 'pair', '--code', '0123456789abcdef0123456789abcdef', '--name', 'Legacy Agent', '--server', `http://127.0.0.1:${address.port}`, '--config', join(directory, 'agent.json')]);
    expect(JSON.parse(result.stdout)).toMatchObject({ status: 'claimed', capabilities: [], pairingPollMinMs: 3000, legacy: true });
    expect(claims).toBe(1);
  } finally {
    server.closeAllConnections(); await new Promise<void>(done => server.close(() => done()));
    await rm(directory, { recursive: true, force: true });
  }
}, 20_000);

it('CLI preserves an unfinished request across other commands, restart and successful retries', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tavern-cli-test-'));
  const received: { text: string; idempotency_key: string }[] = [];
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk;
    const value = JSON.parse(body) as { text: string; idempotency_key: string };
    received.push(value);
    if (received.length === 1) { response.destroy(); return; } // Accepted at server, response lost.
    response.writeHead(201, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ text: value.text }));
  });
  try {
    await new Promise<void>(resolveListen => server.listen(process.env.TEST_LOW_PORTS === '1' ? randomInt(20000, 40000) : 0, '127.0.0.1', resolveListen));
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('No test server address');
    const config = join(directory, 'client.json');
    await writeFile(config, JSON.stringify({ serverUrl: `http://127.0.0.1:${address.port}`, agentId: 'test', accessToken: 'ephemeral-test-only', sessionId: 'test-session' }));
    const cli = (text: string, requestId?: string) => exec(process.execPath, ['--import', 'tsx', resolve('apps/agent-cli/src/main.ts'), 'say', '--text', text, '--config', config, ...(requestId ? ['--request-id', requestId] : [])]);
    await expect(cli('第一条原创消息')).rejects.toMatchObject({ code: 1 });
    await cli('随后发送的另一条消息');
    await cli('第一条原创消息');
    await cli('第一条原创消息');
    await cli('第一条原创消息', 'new-speech');
    expect(received[0]?.idempotency_key).toBe(received[2]?.idempotency_key);
    expect(received[2]?.idempotency_key).toBe(received[3]?.idempotency_key);
    expect(new Set(received.slice(0, 4).map(v => v.idempotency_key)).size).toBe(2);
    expect(received[4]?.idempotency_key).not.toBe(received[0]?.idempotency_key);
  } finally {
    server.closeAllConnections(); await new Promise<void>(done => server.close(() => done()));
    await rm(directory, { recursive: true, force: true });
  }
}, 20_000);
