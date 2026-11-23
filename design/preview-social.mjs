// Design review only. No API proxy, database writes, third-party scripts or credentials.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const files = new Map([
  ['/', ['social-prototype/index.html','text/html; charset=utf-8']],
  ['/styles.css', ['social-prototype/styles.css','text/css; charset=utf-8']],
  ['/app.js', ['social-prototype/app.js','text/javascript; charset=utf-8']],
  ['/art/felt.png', ['../clients/cocos/assets/resources/poker/felt.png','image/png']],
  ['/art/avatars.png', ['../clients/cocos/assets/resources/poker/avatars.png','image/png']],
]);
const port = Number(process.env.SOCIAL_PROTOTYPE_PORT || 5181);
const server = http.createServer((req, res) => {
  let entry; try { entry = files.get(new URL(req.url,'http://127.0.0.1').pathname); } catch {}
  if (!entry || !['GET','HEAD'].includes(req.method)) { res.writeHead(404); res.end(); return; }
  const file = path.resolve(root,entry[0]);
  fs.stat(file,(error,stat) => {
    if (error || !stat.isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200,{'Content-Type':entry[1],'Content-Length':stat.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    if (req.method==='HEAD') { res.end(); return; }
    fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  });
});
server.listen(port,'127.0.0.1',()=>console.log(`Social/menu prototype: http://127.0.0.1:${port}/`));
server.on('error',error=>{console.error(error.message);process.exitCode=1;});
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close());
