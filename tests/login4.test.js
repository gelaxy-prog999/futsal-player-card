import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../lib/api.js';
import { testDb, ROSTER } from './helpers.js';

const T0 = new Date('2026-12-07T12:00:00Z');
const later = (min) => new Date(T0.getTime() + min * 60000);

async function world() {
  const query = await testDb();
  const call = (method, path, body, token, now = T0, ip = '1.1.1.1') => handle({ query, method, path, body, token, now, ip });
  const setup = await call('POST', '/api/setup', { roster: ROSTER });
  const tok = Object.fromEntries(setup.body.links.map((l) => [l.name, l.token]));
  const all = (await call('GET', '/api/admin/members', null, tok['관리자A'])).body.members;
  const id = Object.fromEntries(all.map((m) => [m.name, m.id]));
  const firstTime = async (name, pin, role = 'player', ip) => {
    const a = await call('POST', '/api/login4', { pin, role }, undefined, T0, ip);
    assert.equal(a.body.needName, true, JSON.stringify(a.body));
    return call('POST', '/api/register4', { pin, role, id: id[name] }, undefined, T0, ip);
  };
  return { query, call, tok, id, firstTime };
}

test('처음: 4자리 → 이름 고르기(미등록만) → 등록, 다음부터 4자리만', async () => {
  const w = await world();
  const a = await w.call('POST', '/api/login4', { pin: '1234', role: 'player' });
  assert.equal(a.status, 200);
  assert.equal(a.body.needName, true);
  assert.equal(a.body.names.length, 20);
  assert.deepEqual(Object.keys(a.body.names[0]).sort(), ['id', 'name', 'short']);
  const r = await w.call('POST', '/api/register4', { pin: '1234', role: 'player', id: w.id['선수01'] });
  assert.equal(r.status, 200);
  assert.ok(r.setToken);
  const again = await w.call('POST', '/api/login4', { pin: '1234', role: 'player' });
  assert.equal(again.body.me.name, '선수01');
  assert.ok(again.setToken);
  // 등록된 사람은 미등록 목록에서 빠짐
  const b = await w.call('POST', '/api/login4', { pin: '5555', role: 'player' });
  assert.equal(b.body.names.length, 19);
});

test('같은 번호는 두 사람이 못 씀, 이미 등록한 사람은 다시 등록 못 함', async () => {
  const w = await world();
  await w.firstTime('선수01', '1234');
  assert.equal((await w.call('POST', '/api/register4', { pin: '1234', role: 'player', id: w.id['선수02'] })).status, 409);
  assert.equal((await w.call('POST', '/api/register4', { pin: '9999', role: 'player', id: w.id['선수01'] })).status, 409);
});

test('매니저: 지정된 사람만, 미등록 목록도 매니저만', async () => {
  const w = await world();
  await w.firstTime('선수01', '1234');
  const no = await w.call('POST', '/api/login4', { pin: '1234', role: 'manager' });
  assert.equal(no.status, 403);
  const a = await w.call('POST', '/api/login4', { pin: '7777', role: 'manager' });
  assert.ok(a.body.names.every((n) => n.name.startsWith('관리자')));
  assert.equal((await w.call('POST', '/api/register4', { pin: '7777', role: 'manager', id: w.id['선수02'] })).status, 403);
  const ok = await w.call('POST', '/api/register4', { pin: '7777', role: 'manager', id: w.id['관리자B'] });
  const me = await w.call('GET', '/api/me', null, ok.setToken);
  assert.equal(me.body.me.isAdmin, true);
  assert.equal(me.body.me.role, 'manager');
});

test('매니저도 플레이어로 들어오면 편집 권한 없음', async () => {
  const w = await world();
  await w.firstTime('관리자C', '3030', 'manager');
  const p = await w.call('POST', '/api/login4', { pin: '3030', role: 'player' });
  const me = await w.call('GET', '/api/me', null, p.setToken);
  assert.equal(me.body.me.isAdmin, false);
  assert.equal(me.body.me.role, 'player');
  assert.equal((await w.call('POST', '/api/members', { name: '새사람' }, p.setToken)).status, 403);
});

test('4자리 숫자가 아니면 400, 역할이 이상하면 400', async () => {
  const w = await world();
  for (const pin of ['123', '12345', 'abcd', '', null]) assert.equal((await w.call('POST', '/api/login4', { pin, role: 'player' })).status, 400, String(pin));
  assert.equal((await w.call('POST', '/api/login4', { pin: '1234', role: 'boss' })).status, 400);
});

test('같은 곳에서 미등록 번호를 10분에 8번 넘게 넣으면 막힘', async () => {
  const w = await world();
  for (let i = 0; i < 8; i += 1) assert.equal((await w.call('POST', '/api/login4', { pin: String(1000 + i), role: 'player' }, undefined, T0, '9.9.9.9')).status, 200);
  const blocked = await w.call('POST', '/api/login4', { pin: '2000', role: 'player' }, undefined, later(1), '9.9.9.9');
  assert.equal(blocked.status, 429);
  assert.equal((await w.call('POST', '/api/login4', { pin: '2001', role: 'player' }, undefined, later(1), '8.8.8.8')).status, 200);
  assert.equal((await w.call('POST', '/api/login4', { pin: '2002', role: 'player' }, undefined, later(12), '9.9.9.9')).status, 200);
});

test('나가기: 세션이 끊김', async () => {
  const w = await world();
  const r = await w.firstTime('선수03', '4444');
  const out = await w.call('POST', '/api/logout', {}, r.setToken);
  assert.equal(out.status, 200);
  assert.equal(out.clearToken, true);
  assert.equal((await w.call('GET', '/api/me', null, r.setToken)).status, 401);
});

test('번호 초기화와 링크 재발급은 로그인을 끊고, 초기화 후 다시 등록 가능', async () => {
  const w = await world();
  const r = await w.firstTime('선수04', '1212');
  assert.equal((await w.call('POST', `/api/members/${w.id['선수04']}/reset-pin`, {}, w.tok['선수05'])).status, 403);
  assert.equal((await w.call('POST', `/api/members/${w.id['선수04']}/reset-pin`, {}, w.tok['관리자A'])).status, 200);
  assert.equal((await w.call('GET', '/api/me', null, r.setToken)).status, 401);
  const r2 = await w.firstTime('선수04', '3434');
  await w.call('POST', `/api/members/${w.id['선수04']}/reissue`, {}, w.tok['관리자A']);
  assert.equal((await w.call('GET', '/api/me', null, r2.setToken)).status, 401);
});

test('번호는 원문으로 저장하지 않고, 공개 이름 목록 주소는 없음', async () => {
  const w = await world();
  await w.firstTime('선수06', '5678');
  const [row] = await w.query('select pin4_hash from members where id = $1', [w.id['선수06']]);
  assert.ok(row.pin4_hash && !row.pin4_hash.includes('5678'));
  assert.equal((await w.call('GET', '/api/roster')).status, 404);
});

test('개인 링크 로그인은 관리자면 매니저 권한 그대로', async () => {
  const w = await world();
  const me = await w.call('GET', '/api/me', null, w.tok['관리자A']);
  assert.equal(me.body.me.role, 'manager');
  assert.equal(me.body.me.isAdmin, true);
});

test('이름 고르기 목록은 성을 뺀 이름', async () => {
  const w = await world();
  await w.call('POST', '/api/members', { name: '공담' }, w.tok['관리자A']);
  const a = await w.call('POST', '/api/login4', { pin: '4321', role: 'player' });
  const row = a.body.names.find((n) => n.name === '공담');
  assert.equal(row.short, '담');
});
