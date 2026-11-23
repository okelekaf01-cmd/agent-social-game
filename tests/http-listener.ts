import { randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
/** Optional local workaround for Windows ephemeral-port exhaustion; CI defaults to OS allocation. */
export function listenForTest(app: FastifyInstance): Promise<string> {
  const port = process.env.TEST_LOW_PORTS === '1' ? randomInt(20000, 40000) : 0;
  return app.listen({host:'127.0.0.1',port});
}
