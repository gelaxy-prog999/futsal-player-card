// 로컬 개발 서버: PGlite(메모리 DB) + public/ 정적 파일 + /api/* → handle().
// 개발 전용: POST /dev/now {iso} 로 서버 시각을 바꿀 수 있다(평가 기간 시험용).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { handle } from '../lib/api.js';
import { makeQuery, migrate } from '../lib/db.js';

const PORT = Number(process.env.PORT || 8787);
const ROOT = new URL('../public/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

const query = makeQuery(new PGlite());
await migrate(query);
let devNow = null;

function cookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

async function body(req) {
  let s = '';
  for await (const c of req) s += c;
  try { return s ? JSON.parse(s) : {}; } catch { return {}; }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/dev/now' && req.method === 'POST') {
    const b = await body(req);
    devNow = b.iso ? new Date(b.iso) : null;
    res.end(JSON.stringify({ now: devNow }));
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    const r = await handle({ query, method: req.method, path: url.pathname, body: await body(req), token: cookie(req.headers.cookie, 'fp'), now: devNow || new Date(), ip: req.socket.remoteAddress });
    const headers = { 'Content-Type': 'application/json; charset=utf-8' };
    if (r.clearToken) headers['Set-Cookie'] = 'fp=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax';
    else if (r.setToken) headers['Set-Cookie'] = `fp=${encodeURIComponent(r.setToken)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`;
    res.writeHead(r.status, headers);
    res.end(JSON.stringify(r.body));
    return;
  }
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const file = normalize(join(ROOT, rel));
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('not found');
  }
}).listen(PORT, () => console.log(`dev server http://localhost:${PORT}`));
