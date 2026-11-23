import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../build/web');
const port = Number(process.env.CLIENT_PORT || 5174);
const api = new URL(process.env.GAME_API_URL || 'http://127.0.0.1:3001');
// Isolated QA services must not replace the user's ordinary localhost/127.0.0.1 login cookie.
const cookiePrefix = process.env.PREVIEW_COOKIE_PREFIX || '';
if (cookiePrefix && !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(cookiePrefix)) throw new Error('Invalid preview cookie prefix');
if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error('Run pnpm client:build first.');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.woff': 'font/woff' };
http.createServer((req, res) => {
  if (req.url.startsWith('/v1/')) {
    const headers={...req.headers,host:api.host};
    if(cookiePrefix){const isolated=req.headers.cookie?.split(';').map(c=>c.trim()).find(c=>c.startsWith(cookiePrefix+'tavern_player='));if(isolated)headers.cookie=isolated.slice(cookiePrefix.length);else delete headers.cookie;}
    const upstream = http.request(new URL(req.url, api), { method: req.method, headers }, answer => {
      const replyHeaders={...answer.headers};
      if(cookiePrefix&&replyHeaders['set-cookie'])replyHeaders['set-cookie']=replyHeaders['set-cookie'].map(c=>c.replace(/^tavern_player=/,cookiePrefix+'tavern_player='));
      res.writeHead(answer.statusCode, replyHeaders); answer.pipe(res);
    });
    upstream.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' }); res.end('{"error":{"reason":"规则服务器未连接"}}'); });
    req.pipe(upstream); res.on('close', () => upstream.destroy()); return;
  }
  let pathname; try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400); res.end(); return; }
  // Creator asset URLs are relative. A root base keeps nested game links reloadable.
  const file = path.resolve(root, '.' + pathname);
  if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403); res.end(); return; }
  const isAsset = fs.existsSync(file) && fs.statSync(file).isFile();
  if (!isAsset && path.extname(pathname)) { res.writeHead(404); res.end(); return; }
  const chosen = isAsset ? file : path.join(root, 'index.html');
  // Creator replaces the build directory while rebuilding. Keep this server alive across that window.
  if (!fs.existsSync(chosen)) { res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '5' }); res.end('预览正在构建，请稍后刷新。'); return; }
  let html;
  if (path.extname(chosen) === '.html') {
    try { html = fs.readFileSync(chosen, 'utf8'); }
    catch { res.writeHead(503, { 'Retry-After': '5' }); res.end('Preview rebuilding'); return; }
  }
  res.writeHead(200, { 'Content-Type': mime[path.extname(chosen)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  if (path.extname(chosen) === '.html') {
    res.end(html.replace('<head>', '<head><base href="/">').replace('<title>Cocos Creator | ATownTavern</title>', '<title>A 镇酒馆</title>'));
  } else { const stream = fs.createReadStream(chosen); stream.on('error', () => res.destroy()); stream.pipe(res); }
}).listen(port, '127.0.0.1', () => console.log(`Cocos preview: http://127.0.0.1:${port}/ ; API: ${api.origin}`));
