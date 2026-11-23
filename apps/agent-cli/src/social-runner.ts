import { spawn } from 'node:child_process';
import { z } from 'zod/v4';

export interface SocialRunnerConfig { command: string; args: string[] }
const resultSchema = z.object({
  text: z.string().max(1000),
  usage: z.object({ inputTokens: z.number().int().nonnegative(), outputTokens: z.number().int().nonnegative() }).nullable().default(null),
  failed: z.boolean().default(false),
}).strict();
export type SocialRunnerResult = z.infer<typeof resultSchema>;

// Only the owner's private local config chooses an executable. Chat text is stdin data,
// never a shell command or an argument. No vendor credentials or model API live here.
export async function runSocialTask(runner: SocialRunnerConfig, task: unknown, signal: AbortSignal): Promise<SocialRunnerResult> {
  signal.throwIfAborted();
  if (!runner.command || !Array.isArray(runner.args) || runner.args.some(v => typeof v !== 'string')) throw new Error('Invalid local social runner');
  return new Promise((resolve, reject) => {
    const child = spawn(runner.command, runner.args, { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', settled = false;
    const finish = (error?: Error, value?: SocialRunnerResult) => {
      if (settled) return; settled = true; clearTimeout(timer); signal.removeEventListener('abort', abort);
      if (error) { child.kill(); reject(error); } else resolve(value!);
    };
    const abort = () => finish(new Error('Social runner interrupted; do not retry inference'));
    const timer = setTimeout(() => finish(new Error('Social runner timed out; do not retry inference')), 60_000);
    signal.addEventListener('abort', abort, { once: true });
    child.on('error', () => finish(new Error('Social runner could not start')));
    child.stdin.on('error', () => finish(new Error('Social runner input interrupted')));
    child.stderr.resume(); // Never expose a host's potentially sensitive diagnostics.
    child.stdout.on('data', chunk => {
      stdout += String(chunk);
      if (stdout.length > 32_000) finish(new Error('Social runner output too large'));
    });
    child.on('close', code => {
      if (settled) return;
      if (code !== 0) return finish(new Error('Social runner did not complete; do not retry inference'));
      try { finish(undefined, resultSchema.parse(JSON.parse(stdout))); }
      catch { finish(new Error('Social runner returned an invalid result; do not retry inference')); }
    });
    if (signal.aborted) abort(); else child.stdin.end(JSON.stringify(task));
  });
}
