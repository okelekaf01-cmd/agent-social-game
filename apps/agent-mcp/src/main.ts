import { resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createPartyMcp } from './server.js';

const args = process.argv.slice(2); if (args[0] === '--') args.shift();
const matchOnly = args.at(-1) === '--match';
if (matchOnly) args.pop();
if (args.length && (args.length !== 2 || args[0] !== '--config')) throw new Error('Use --config PATH');
if (matchOnly && !args[1]) throw new Error('Match mode requires a private seat configuration');
const server = createPartyMcp(resolve(args[1] ?? '.data/agent-client.json'), matchOnly);
await server.connect(new StdioServerTransport());
process.on('SIGINT', () => { void server.close().then(() => process.exit(0)); });
process.on('SIGTERM', () => { void server.close().then(() => process.exit(0)); });
// stdout belongs exclusively to the protocol. No credentials are printed during startup.
