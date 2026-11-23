import { resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createPartyMcp } from './server.js';

const args = process.argv.slice(2); if (args[0] === '--') args.shift();
if (args.length && (args.length !== 2 || args[0] !== '--config')) throw new Error('Use --config PATH');
const server = createPartyMcp(resolve(args[1] ?? '.data/agent-client.json'));
await server.connect(new StdioServerTransport());
process.on('SIGINT', () => { void server.close().then(() => process.exit(0)); });
process.on('SIGTERM', () => { void server.close().then(() => process.exit(0)); });
// stdout belongs exclusively to the protocol. No credentials are printed during startup.
