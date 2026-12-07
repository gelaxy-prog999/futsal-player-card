// Vercel 함수 껍데기: 요청을 lib/api.js의 handle()로 넘긴다.
// vercel.json이 /api/어떤/경로 를 /api/index?path=어떤/경로 로 보낸다.
import { neon } from '@neondatabase/serverless';
import { handle } from '../lib/api.js';
import { makeQuery } from '../lib/db.js';

let query;
function getQuery() {
  if (!query) {
    const sql = neon(process.env.DATABASE_URL);
    query = makeQuery({ query: (text, params) => sql.query(text, params) });
  }
  return query;
}

function readCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

async function readBody(req) {
  try {
    if (req.body && typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string') return JSON.parse(req.body);
  } catch { /* 잘못된 JSON은 빈 본문으로 */ }
  return {};
}

// 재작성된 /api/index?path=... 이든 원래 주소든 /api/... 경로로 바꾼다.
export function apiPath(reqUrl) {
  const url = new URL(reqUrl, 'http://x');
  const sub = url.searchParams.get('path');
  if (sub != null && url.pathname.replace(/\/+$/, '') === '/api/index') return '/api/' + sub.replace(/^\/+/, '');
  return url.pathname;
}

export default async function (req, res) {
  const path = apiPath(req.url);
  const result = await handle({
    setupKey: process.env.SETUP_KEY || null,
    ip: String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null,
    query: getQuery(),
    method: req.method,
    path,
    body: await readBody(req),
    token: readCookie(req.headers.cookie, 'fp'),
    now: new Date(),
  });
  if (result.clearToken) {
    res.setHeader('Set-Cookie', 'fp=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
  } else if (result.setToken) {
    res.setHeader('Set-Cookie', `fp=${encodeURIComponent(result.setToken)}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`);
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.body);
}
