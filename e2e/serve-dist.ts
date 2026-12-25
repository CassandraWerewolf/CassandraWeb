// Serves the built site (web/dist) the way production will (plan "Serving
// without nginx"): index.html with a fresh nonce and the page's security
// headers (server/src/web/page.ts) for every page address, hashed assets with
// their own type, and /api passed to the test API. Only for the browser tests
// (e2e/run.sh); phase 9 does this in Fastify.
//
// Usage: tsx e2e/serve-dist.ts <port> <api url>
import { createServer, request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { newNonce, pageHeaders, pageHtml } from '../server/src/web/page.ts';

const [port = '5198', api = 'http://127.0.0.1:3199'] = process.argv.slice(2);
const dist = resolve(import.meta.dirname, '../web/dist');
const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const template = await readFile(join(dist, 'index.html'), 'utf8');

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    const target = new URL(url.pathname + url.search, api);
    const proxied = request(target, { method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    proxied.on('error', () => res.writeHead(502).end());
    req.pipe(proxied);
    return;
  }
  const path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  const type = TYPES[extname(path)];
  if (type) {
    try {
      const body = await readFile(join(dist, path));
      res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
    return;
  }
  const nonce = newNonce();
  res.writeHead(200, pageHeaders(nonce)).end(pageHtml(template, nonce));
}).listen(Number(port), '127.0.0.1');
