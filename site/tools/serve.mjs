#!/usr/bin/env node
/**
 * The built site (site/dist) as Vercel serves it: brotli, and the redirects of its vercel.json. For the SEO check and
 * the speed numbers on this machine.   node site/tools/serve.mjs [port]   (0 or none: a free one). Prints its address.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.mp4': 'video/mp4', '.vtt': 'text/vtt', '.pdf': 'application/pdf' };

export async function serve(port = 0) {
  const { redirects = [] } = JSON.parse(readFileSync(path.join(DIST, 'vercel.json'), 'utf8'));
  const small = new Map();
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const r = redirects.find((x) => x.source === url);
    if (r && !r.has) { res.writeHead(r.statusCode ?? (r.permanent ? 308 : 307), { location: r.destination }); return res.end(); }
    let file = path.join(DIST, url);
    if (url.endsWith('/')) file = path.join(file, 'index.html');
    if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    const ext = path.extname(file), head = { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'public, max-age=3600' };
    let body = readFileSync(file);
    if (/^\.(html|js|css|svg|json|txt|xml|vtt)$/.test(ext)) {
      if (!small.has(file)) small.set(file, brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }));
      body = small.get(file); head['content-encoding'] = 'br';
    }
    res.writeHead(200, head); res.end(body);
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log((await serve(Number(process.argv[2] ?? 0))).origin);
