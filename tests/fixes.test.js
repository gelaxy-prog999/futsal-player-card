import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { handle } from '../lib/api.js';
import { makeQuery } from '../lib/db.js';
import { testDb, ROSTER } from './helpers.js';
import { apiPath } from '../api/index.js';

test('I1: 설정 키가 정해져 있으면 키 없이는 403', async () => {
  const query = await testDb();
  const r = await handle({ query, method: 'POST', path: '/api/setup', body: { roster: ROSTER }, setupKey: 'k-123' });
  assert.equal(r.status, 403);
  const ok = await handle({ query, method: 'POST', path: '/api/setup', body: { key: 'k-123', roster: ROSTER }, setupKey: 'k-123' });
  assert.equal(ok.status, 200);
});

test('I1: 동시에 두 번 불러도 명단은 20명', async () => {
  const query = await testDb();
  const [a, b] = await Promise.all([
    handle({ query, method: 'POST', path: '/api/setup', body: { roster: ROSTER } }),
    handle({ query, method: 'POST', path: '/api/setup', body: { roster: ROSTER } }),
  ]);
  const [{ n }] = await query('select count(*)::int as n from members');
  assert.equal(n, 20);
  assert.deepEqual([a.status, b.status].sort(), [200, 403]);
});

test('M3: 설정 전에 들어오면 500이 아니라 401', async () => {
  const query = makeQuery(new PGlite());
  const r = await handle({ query, method: 'GET', path: '/api/me', body: null, token: 'x' });
  assert.equal(r.status, 401);
});

test('M5: 경로는 ?path= 가 없으면 주소에서 읽는다', () => {
  assert.equal(apiPath('/api/index?path=members%2F3%2Fcard'), '/api/members/3/card');
  assert.equal(apiPath('/api/index?path=me'), '/api/me');
  assert.equal(apiPath('/api/members/3/card'), '/api/members/3/card');
});
