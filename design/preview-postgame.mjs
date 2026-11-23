// Local design review only; no API proxy, game database or package dependency.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const designRoot = path.dirname(fileURLToPath(import.meta.url));
const files = new Map([
  ['/', [path.join(designRoot, 'postgame-prototype.html'), 'text/html; charset=utf-8']],
  ['/design/postgame-prototype.html', [path.join(designRoot, 'postgame-prototype.html'), 'text/html; charset=utf-8']],
  ['/clients/cocos/assets/resources/poker/felt.png', [path.join(designRoot, '../clients/cocos/assets/resources/poker/felt.png'), 'image/png']],
  ['/clients/cocos/assets/resources/poker/avatars.png', [path.join(designRoot, '../clients/cocos/assets/resources/poker/avatars.png'), 'image/png']],
]);

const server = http.createServer((request, response) => {
  let pathname;
  try { pathname = new URL(request.url, 'http://127.0.0.1').pathname; }
  catch { response.writeHead(400); response.end(); return; }
  const file = files.get(pathname);
  if (!file || !['GET', 'HEAD'].includes(request.method)) { response.writeHead(404); response.end(); return; }
  fs.stat(file[0], (error, stat) => {
    if (error || !stat.isFile()) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': file[1], 'Content-Length': stat.size, 'Cache-Control': 'no-store' });
    if (request.method === 'HEAD') { response.end(); return; }
    const stream = fs.createReadStream(file[0]);
    stream.on('error', () => response.destroy());
    stream.pipe(response);
  });
});
server.listen(5175, '127.0.0.1', () => console.log('Post-game prototype: http://127.0.0.1:5175/'));
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
