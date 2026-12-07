import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { handle } from '../lib/api.js';
import { makeQuery } from '../lib/db.js';
import { testDb, ROSTER } from './helpers.js';

const T0 = new Date('2026-12-07T12:00:00Z');
const later = (min) => new Date(T0.getTime() + min * 60000);

async function world() {
  const query = await testDb();
  const call = (method, path, body, token, now = T0) => handle({ query, method, path, body, token, now });
  const setup = await call('POST', '/api/setup', { roster: ROSTER });
  const tok = Object.fromEntries(setup.body.links.map((l) => [l.name, l.token]));
  const roster = (await call('GET', '/api/roster')).body.members;
  const id = Object.fromEntries(roster.map((m) => [m.name, m.id]));
  return { query, call, tok, id, roster };
}

test('roster: 로그인 없이 활성 팀원 이름과 id만', async () => {
  const w = await world();
  assert.equal(w.roster.length, 20);
  assert.deepEqual(Object.keys(w.roster[0]).sort(), ['id', 'name']);
  await w.call('PATCH', `/api/members/${w.id['선수01']}`, { active: false }, w.tok['관리자A']);
  assert.equal((await w.call('GET', '/api/roster')).body.members.length, 19);
});

test('pin-login: 처음 넣은 번호가 등록되고, 다음엔 그 번호로만', async () => {
  const w = await world();
  const first = await w.call('POST', '/api/pin-login', { id: w.id['선수02'], pin: '1234' });
  assert.equal(first.status, 200);
  assert.equal(first.body.firstTime, true);
  assert.ok(first.setToken);
  assert.equal((await w.call('GET', '/api/me', null, first.setToken)).body.me.name, '선수02');
  const again = await w.call('POST', '/api/pin-login', { id: w.id['선수02'], pin: '1234' });
  assert.equal(again.status, 200);
  assert.equal(again.body.firstTime, false);
  assert.equal((await w.call('POST', '/api/pin-login', { id: w.id['선수02'], pin: '9999' })).status, 401);
  // 개인 링크도 계속 됨
  assert.equal((await w.call('GET', '/api/me', null, w.tok['선수02'])).status, 200);
});

test('pin-login: 4자리 숫자가 아니면 400, 없는 사람·비활성은 401', async () => {
  const w = await world();
  for (const pin of ['123', '12345', 'abcd', '', null]) {
    assert.equal((await w.call('POST', '/api/pin-login', { id: w.id['선수03'], pin })).status, 400, String(pin));
  }
  assert.equal((await w.call('POST', '/api/pin-login', { id: 99999, pin: '1234' })).status, 401);
  await w.call('PATCH', `/api/members/${w.id['선수03']}`, { active: false }, w.tok['관리자A']);
  assert.equal((await w.call('POST', '/api/pin-login', { id: w.id['선수03'], pin: '1234' })).status, 401);
});

test('pin-login: 5번 틀리면 10분 잠금', async () => {
  const w = await world();
  const id = w.id['선수04'];
  await w.call('POST', '/api/pin-login', { id, pin: '4321' });
  for (let i = 0; i < 5; i += 1) assert.equal((await w.call('POST', '/api/pin-login', { id, pin: '0000' })).status, 401);
  const locked = await w.call('POST', '/api/pin-login', { id, pin: '4321' }, undefined, later(1));
  assert.equal(locked.status, 429);
  assert.match(locked.body.error, /10분/);
  assert.equal((await w.call('POST', '/api/pin-login', { id, pin: '4321' }, undefined, later(11))).status, 200);
});

test('번호는 원문으로 저장하지 않는다', async () => {
  const w = await world();
  await w.call('POST', '/api/pin-login', { id: w.id['선수05'], pin: '5678' });
  const [row] = await w.query('select pin_hash from members where id = $1', [w.id['선수05']]);
  assert.ok(row.pin_hash && !row.pin_hash.includes('5678'));
});

test('관리자 번호 초기화: 번호와 로그인이 지워지고 새 번호로 다시 등록', async () => {
  const w = await world();
  const id = w.id['선수06'];
  const s = (await w.call('POST', '/api/pin-login', { id, pin: '1111' })).setToken;
  assert.equal((await w.call('POST', `/api/members/${id}/reset-pin`, {}, w.tok['선수07'])).status, 403);
  assert.equal((await w.call('POST', `/api/members/${id}/reset-pin`, {}, w.tok['관리자A'])).status, 200);
  assert.equal((await w.call('GET', '/api/me', null, s)).status, 401);
  const r = await w.call('POST', '/api/pin-login', { id, pin: '2222' });
  assert.equal(r.body.firstTime, true);
});

test('링크 재발급은 번호 로그인도 끊는다', async () => {
  const w = await world();
  const id = w.id['선수08'];
  const s = (await w.call('POST', '/api/pin-login', { id, pin: '3333' })).setToken;
  await w.call('POST', `/api/members/${id}/reissue`, {}, w.tok['관리자A']);
  assert.equal((await w.call('GET', '/api/me', null, s)).status, 401);
});

test('예전 스키마 DB도 자동으로 새 칸이 생긴다', async () => {
  const query = makeQuery(new PGlite());
  await query(`create table members (id serial primary key, name text not null, position text, foot text,
    regular boolean not null default false, is_admin boolean not null default false, active boolean not null default true,
    token_hash text unique, created_at timestamptz not null default now())`);
  await query("insert into members(name, is_admin) values ('옛사람', true)");
  const roster = await handle({ query, method: 'GET', path: '/api/roster', body: null, now: T0 });
  assert.equal(roster.status, 200);
  const r = await handle({ query, method: 'POST', path: '/api/pin-login', body: { id: roster.body.members[0].id, pin: '1234' }, now: T0 });
  assert.equal(r.status, 200);
});
