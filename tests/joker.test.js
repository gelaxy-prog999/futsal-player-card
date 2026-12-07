import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../lib/api.js';
import { testDb, ROSTER } from './helpers.js';

const OPEN = new Date('2026-12-09T13:00:00Z');
const MON = new Date('2026-12-07T03:00:00Z');

async function world() {
  const query = await testDb();
  const call = (method, path, body, token, now = MON) => handle({ query, method, path, body, token, now, rng: () => 0.3 });
  const setup = await call('POST', '/api/setup', { roster: ROSTER });
  const tok = Object.fromEntries(setup.body.links.map((l) => [l.name, l.token]));
  const roster = (await call('GET', '/api/admin/members', null, tok['관리자A'])).body.members;
  const id = Object.fromEntries(roster.map((m) => [m.name, m.id]));
  const names = ROSTER.map((r) => r.name);
  return { query, call, tok, id, names, admin: tok['관리자A'] };
}

test('recommend: 11명은 나누어떨어지지 않아 400 (용병이나 깍두기 필요)', async () => {
  const w = await world();
  const memberIds = w.names.slice(0, 11).map((n) => w.id[n]);
  const r = await w.call('POST', '/api/recommend', { memberIds, guests: [], teamCount: 2 }, w.admin);
  assert.equal(r.status, 400);
  assert.match(r.body.error, /용병|깍두기/);
});

test('recommend: 11명 + 깍두기 1명 → 5대5, 깍두기는 팀에 없음', async () => {
  const w = await world();
  const memberIds = w.names.slice(0, 11).map((n) => w.id[n]);
  const jokerId = memberIds[10];
  const r = await w.call('POST', '/api/recommend', { memberIds, guests: [], teamCount: 2, jokerId }, w.admin);
  assert.equal(r.status, 200);
  const c = r.body.candidates[0];
  assert.deepEqual(c.teams.map((t) => t.players.length), [5, 5]);
  assert.ok(!c.teams.flatMap((t) => t.players).some((p) => p.id === jokerId));
  assert.deepEqual(r.body.joker, { id: jokerId, name: w.names[10] });
});

test('recommend: 깍두기는 출석한 팀원이어야 함', async () => {
  const w = await world();
  const memberIds = w.names.slice(0, 11).map((n) => w.id[n]);
  const r = await w.call('POST', '/api/recommend', { memberIds, guests: [], teamCount: 2, jokerId: w.id[w.names[15]] }, w.admin);
  assert.equal(r.status, 400);
});

test('recommend: 11명 + 용병 1명 → 6대6', async () => {
  const w = await world();
  const memberIds = w.names.slice(0, 11).map((n) => w.id[n]);
  const r = await w.call('POST', '/api/recommend', { memberIds, guests: ['용병 1'], teamCount: 2 }, w.admin);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.candidates[0].teams.map((t) => t.players.length), [6, 6]);
});

test('matchups: 팀 인원이 다르면 400', async () => {
  const w = await world();
  const ids = w.names.slice(0, 11).map((n) => ({ id: w.id[n] }));
  const r = await w.call('POST', '/api/matchups', { teams: [{ color: 'blue', players: ids.slice(0, 5) }, { color: 'yellow', players: ids.slice(5) }] }, w.admin);
  assert.equal(r.status, 400);
});

test('깍두기: 매치업에 저장되고, 평가하고 평가받으며, 번호는 없음', async () => {
  const w = await world();
  const ids = w.names.slice(0, 11).map((n) => w.id[n]);
  const joker = ids[10];
  const r = await w.call('POST', '/api/matchups', {
    date: '2026-12-09', joker: { id: joker },
    teams: [{ color: 'blue', players: ids.slice(0, 5).map((id) => ({ id })) }, { color: 'yellow', players: ids.slice(5, 10).map((id) => ({ id })) }],
  }, w.admin);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const jokerTok = w.tok[w.names[10]];
  const g = await w.call('GET', '/api/rating', null, jokerTok, OPEN);
  assert.deepEqual(g.body.matchup.joker, { id: joker, name: w.names[10] });
  assert.equal(g.body.registered, true);
  assert.equal(g.body.targets.length, 10);
  assert.deepEqual(g.body.matchup.teams.map((t) => t.players.length), [5, 5]);
  // 다른 팀원이 깍두기를 평가
  const other = await w.call('GET', '/api/rating', null, w.tok[w.names[0]], OPEN);
  assert.ok(other.body.targets.some((t) => t.id === joker));
  const put = await w.call('PUT', '/api/rating', { matchupId: r.body.matchup.id, ratings: { [joker]: ['pivo'] } }, w.tok[w.names[0]], OPEN);
  assert.equal(put.status, 200);
  // 카드 배너
  const card = await w.call('GET', `/api/members/${joker}/card`, null, jokerTok, OPEN);
  assert.deepEqual(card.body.current, { color: 'joker', number: null, matchDate: '2026-12-09' });
  // 깍두기 번호 지정은 거부
  const n = await w.call('PATCH', `/api/matchups/${r.body.matchup.id}/numbers`, { numbers: { [joker]: 3 } }, w.admin);
  assert.equal(n.status, 400);
});

test('깍두기는 팀에도 들어 있으면 400', async () => {
  const w = await world();
  const ids = w.names.slice(0, 10).map((n) => w.id[n]);
  const r = await w.call('POST', '/api/matchups', {
    joker: { id: ids[0] },
    teams: [{ color: 'blue', players: ids.slice(0, 5).map((id) => ({ id })) }, { color: 'yellow', players: ids.slice(5, 10).map((id) => ({ id })) }],
  }, w.admin);
  assert.equal(r.status, 400);
});
