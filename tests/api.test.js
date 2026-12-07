import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../lib/api.js';
import { testDb, ROSTER } from './helpers.js';

const BEFORE = new Date('2026-12-09T11:59:59Z'); // 수 20:59 KST
const OPEN = new Date('2026-12-09T13:00:00Z'); // 수 22:00 KST
const CLOSED = new Date('2026-12-09T15:00:00Z'); // 목 00:00 KST
const MON = new Date('2026-12-07T03:00:00Z');

async function world() {
  const query = await testDb();
  const call = (method, path, body, token, now = MON) => handle({ query, method, path, body, token, now, rng: () => 0.3 });
  const setup = await call('POST', '/api/setup', { roster: ROSTER });
  const tok = Object.fromEntries(setup.body.links.map((l) => [l.name, l.token]));
  const ids = {};
  for (const name of Object.keys(tok)) ids[name] = (await call('GET', '/api/me', null, tok[name])).body.me.id;
  return { query, call, setup, tok, ids };
}

// 재욱(관리자) 포함 6명 + 6명, 용병 1명인 매치업을 만든다
async function makeMatch(w, date = '2026-12-09') {
  const names = Object.keys(w.tok);
  const a = names.slice(0, 6).map((n) => ({ id: w.ids[n] }));
  const b = [...names.slice(6, 11).map((n) => ({ id: w.ids[n] })), { id: null, guest: '용병 1' }];
  const r = await w.call('POST', '/api/matchups', { date, teams: [{ color: 'blue', players: a }, { color: 'yellow', players: b }] }, w.tok['관리자A']);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { id: r.body.matchup.id, inA: names.slice(0, 6), inB: names.slice(6, 11), out: names.slice(11) };
}

test('setup: 처음 한 번만, 링크 20개·관리자 4명', async () => {
  const w = await world();
  assert.equal(w.setup.status, 200);
  assert.equal(w.setup.body.links.length, 20);
  assert.equal(w.setup.body.links.filter((l) => l.isAdmin).length, 4);
  const again = await w.call('POST', '/api/setup', { roster: ROSTER });
  assert.equal(again.status, 403);
  const [{ n }] = await w.query('select count(*)::int as n from members');
  assert.equal(n, 20);
});

test('login과 재발급', async () => {
  const w = await world();
  const ok = await w.call('POST', '/api/login', { token: w.tok['선수05'] });
  assert.equal(ok.status, 200);
  assert.equal(ok.setToken, w.tok['선수05']);
  assert.equal((await w.call('POST', '/api/login', { token: 'wrong' })).status, 401);
  assert.equal((await w.call('GET', '/api/me', null, undefined)).status, 401);
  const re = await w.call('POST', `/api/members/${w.ids['선수05']}/reissue`, {}, w.tok['관리자A']);
  assert.equal(re.status, 200);
  assert.equal((await w.call('GET', '/api/me', null, w.tok['선수05'])).status, 401);
  assert.equal((await w.call('GET', '/api/me', null, re.body.token)).status, 200);
});

test('비관리자는 관리자 기능 403', async () => {
  const w = await world();
  const t = w.tok['선수05'];
  assert.equal((await w.call('POST', '/api/members', { name: '새사람' }, t)).status, 403);
  assert.equal((await w.call('POST', `/api/members/${w.ids['선수06']}/reissue`, {}, t)).status, 403);
  assert.equal((await w.call('POST', '/api/recommend', { memberIds: [], guests: [], teamCount: 2 }, t)).status, 403);
  assert.equal((await w.call('POST', '/api/matchups', { teams: [] }, t)).status, 403);
});

test('평가 기간과 대상 규칙', async () => {
  const w = await world();
  const m = await makeMatch(w);
  const me = m.inA[0];
  const target = m.inB[0];
  const put = (body, who = me, now = OPEN) => w.call('PUT', '/api/rating', { matchupId: m.id, ...body }, w.tok[who], now);
  assert.equal((await put({ ratings: { [w.ids[target]]: ['pivo'] } }, me, BEFORE)).status, 409);
  assert.equal((await put({ ratings: { [w.ids[target]]: ['pivo', 'shoot'] } })).status, 200);
  assert.equal((await put({ ratings: { [w.ids[me]]: ['pivo'] } })).status, 400);
  assert.equal((await put({ ratings: { [w.ids[m.out[0]]]: ['pivo'] } })).status, 400);
  assert.equal((await put({ ratings: { [w.ids[target]]: ['shoot', 'vision', 'pace'] } })).status, 400);
  assert.equal((await put({ ratings: { [w.ids[target]]: ['mood'] } })).status, 400);
  assert.equal((await put({ ratings: { [w.ids[target]]: ['finisher', 'pivo'] } })).status, 400);
  assert.equal((await put({ ratings: { 99999: ['pivo'] } })).status, 400);
  assert.equal((await put({ ratings: { [w.ids[target]]: ['pivo'] } }, m.out[0])).status, 403);
  assert.equal((await put({ ratings: { [w.ids[target]]: ['pivo'] } }, me, CLOSED)).status, 409);
  // 비활성 팀원은 대상에서 빠진다
  await w.call('PATCH', `/api/members/${w.ids[m.inB[1]]}`, { active: false }, w.tok['관리자A']);
  assert.equal((await put({ ratings: { [w.ids[m.inB[1]]]: ['pivo'] } })).status, 400);
  // 취소된 경기
  await w.call('POST', `/api/matchups/${m.id}/cancel`, {}, w.tok['관리자A']);
  assert.equal((await put({ ratings: { [w.ids[target]]: ['pivo'] } })).status, 409);
});

test('평가 수정·삭제와 GET /api/rating', async () => {
  const w = await world();
  const m = await makeMatch(w);
  const me = m.inA[0]; const t1 = m.inB[0]; const t2 = m.inA[1];
  await w.call('PUT', '/api/rating', { matchupId: m.id, ratings: { [w.ids[t1]]: ['pivo'], [w.ids[t2]]: ['fixo'] } }, w.tok[me], OPEN);
  await w.call('PUT', '/api/rating', { matchupId: m.id, ratings: { [w.ids[t1]]: [], [w.ids[t2]]: ['fixo', 'steal'] } }, w.tok[me], OPEN);
  const g = await w.call('GET', '/api/rating', null, w.tok[me], OPEN);
  assert.equal(g.body.state, 'open');
  assert.deepEqual(g.body.mine, { [w.ids[t2]]: ['fixo', 'steal'] });
  assert.equal(g.body.targets.length, 10);
  assert.ok(!g.body.targets.some((t) => t.id === w.ids[me]));
  const guestRow = g.body.matchup.teams[1].players.find((p) => p.guest);
  assert.equal(guestRow.id, null);
  assert.equal(guestRow.number, null);
});

test('익명성: 카드와 평가 화면에 평가자 정보 없음', async () => {
  const w = await world();
  const m = await makeMatch(w);
  const rater = m.inA[0]; const target = m.inB[0];
  await w.call('PUT', '/api/rating', { matchupId: m.id, ratings: { [w.ids[target]]: ['pivo', 'shoot'] } }, w.tok[rater], OPEN);
  const viewer = w.tok[m.inA[2]];
  const card = await w.call('GET', `/api/members/${w.ids[target]}/card`, null, viewer, OPEN);
  const rating = await w.call('GET', '/api/rating', null, viewer, OPEN);
  for (const res of [card, rating]) {
    const s = JSON.stringify(res.body);
    assert.ok(!/rater_id|raterId|"rater"/.test(s), s);
  }
  assert.ok(!JSON.stringify(card.body).includes(rater));
  assert.equal(card.body.counts.pivo, 1);
  assert.equal(card.body.raters, 1);
  assert.equal(card.body.games, 1);
  assert.equal(card.body.styleLine, '피보 · 장점: 슈팅이 정확해요');
  assert.deepEqual(card.body.current, { color: 'yellow', number: 1, matchDate: '2026-12-09' });
});

test('경기 수: 열리기 전과 취소된 경기는 세지 않음', async () => {
  const w = await world();
  const m = await makeMatch(w);
  const who = w.ids[m.inA[0]];
  assert.equal((await w.call('GET', `/api/members/${who}/card`, null, w.tok['관리자A'], BEFORE)).body.games, 0);
  assert.equal((await w.call('GET', `/api/members/${who}/card`, null, w.tok['관리자A'], OPEN)).body.games, 1);
  await w.call('POST', `/api/matchups/${m.id}/cancel`, {}, w.tok['관리자A']);
  assert.equal((await w.call('GET', `/api/members/${who}/card`, null, w.tok['관리자A'], OPEN)).body.games, 0);
});

test('recommend: 11명 + 용병 1명은 6·6', async () => {
  const w = await world();
  const memberIds = Object.values(w.ids).slice(0, 11);
  const r = await w.call('POST', '/api/recommend', { memberIds, guests: ['용병 1'], teamCount: 2 }, w.tok['관리자A']);
  assert.equal(r.status, 200);
  assert.equal(r.body.candidates.length, 3);
  const c = r.body.candidates[0];
  assert.deepEqual(c.teams.map((t) => t.players.length), [6, 6]);
  const g = c.teams.flatMap((t) => t.players).find((p) => p.guest);
  assert.equal(g.id, null);
  assert.equal(g.name, '용병 1');
  assert.ok(c.balancePct >= 0 && c.balancePct <= 100);
  const many = await w.call('POST', '/api/recommend', { memberIds: Object.values(w.ids), guests: ['a'], teamCount: 2 }, w.tok['관리자A']);
  assert.equal(many.status, 400);
});

test('matchups: 번호 자동, 중복 거부, 같은 날짜 중복, 삭제 확인', async () => {
  const w = await world();
  const m = await makeMatch(w);
  const g = await w.call('GET', '/api/rating', null, w.tok[m.inA[0]], OPEN);
  assert.deepEqual(g.body.matchup.teams[0].players.map((p) => p.number), [1, 2, 3, 4, 5, 6]);
  const dup = await w.call('PATCH', `/api/matchups/${m.id}/numbers`, { numbers: { [w.ids[m.inA[0]]]: 2 } }, w.tok['관리자A']);
  assert.equal(dup.status, 400);
  assert.match(dup.body.error, /번호가 겹쳐요/);
  const swap = await w.call('PATCH', `/api/matchups/${m.id}/numbers`, { numbers: { [w.ids[m.inA[0]]]: 2, [w.ids[m.inA[1]]]: 1 } }, w.tok['관리자A']);
  assert.equal(swap.status, 200);
  const again = await w.call('POST', '/api/matchups', { date: '2026-12-09', teams: [{ color: 'blue', players: [{ id: w.ids[m.out[0]] }, { id: w.ids[m.out[1]] }] }, { color: 'green', players: [{ id: w.ids[m.out[2]] }, { id: w.ids[m.out[3]] }] }] }, w.tok['관리자A']);
  assert.equal(again.status, 409);
  await w.call('PUT', '/api/rating', { matchupId: m.id, ratings: { [w.ids[m.inB[0]]]: ['pivo'] } }, w.tok[m.inA[0]], OPEN);
  assert.equal((await w.call('DELETE', `/api/matchups/${m.id}`, {}, w.tok['관리자A'])).status, 409);
  assert.equal((await w.call('DELETE', `/api/matchups/${m.id}`, { confirm: true }, w.tok['관리자A'])).status, 200);
});

test('matchups: 같은 팀원이 두 번, 같은 색 두 번이면 400', async () => {
  const w = await world();
  const a = w.ids['선수05']; const b = w.ids['선수06'];
  const r1 = await w.call('POST', '/api/matchups', { teams: [{ color: 'blue', players: [{ id: a }, { id: b }] }, { color: 'yellow', players: [{ id: a }, { id: w.ids['선수07'] }] }] }, w.tok['관리자A']);
  assert.equal(r1.status, 400);
  const r2 = await w.call('POST', '/api/matchups', { teams: [{ color: 'blue', players: [{ id: a }] }, { color: 'blue', players: [{ id: b }] }] }, w.tok['관리자A']);
  assert.equal(r2.status, 400);
});

test('members: HTML 이름은 그대로 저장, 목록에 스타일 포함', async () => {
  const w = await world();
  const r = await w.call('POST', '/api/members', { name: '<b>x</b>', position: '수비' }, w.tok['관리자A']);
  assert.equal(r.status, 200);
  assert.ok(r.body.token);
  const list = await w.call('GET', '/api/members', null, w.tok['선수05']);
  const row = list.body.members.find((x) => x.name === '<b>x</b>');
  assert.equal(row.styleLine, '아직 받은 평가가 없어요');
  assert.equal(list.body.members.length, 21);
  assert.equal((await w.call('POST', '/api/members', { name: '  ' }, w.tok['관리자A'])).status, 400);
});

test('setup: 명단이 없거나 이름이 겹치거나 관리자가 없으면 400', async () => {
  const query = await testDb();
  const call = (roster) => handle({ query, method: 'POST', path: '/api/setup', body: { roster } });
  assert.equal((await call(undefined)).status, 400);
  assert.equal((await call([{ name: '가', isAdmin: true }, { name: '가', isAdmin: false }])).status, 400);
  assert.equal((await call([{ name: '가', isAdmin: false }, { name: '나', isAdmin: false }])).status, 400);
  assert.equal((await call([{ name: ' ', isAdmin: true }])).status, 400);
  const [{ n }] = await query('select count(*)::int as n from members');
  assert.equal(n, 0);
});

test('번호 초기화: 원하면 이번 주에 그 이름으로 보낸 평가도 지움', async () => {
  const w = await world();
  const m = await makeMatch(w);
  const rater = m.inA[1];
  await w.call('PUT', '/api/rating', { matchupId: m.id, ratings: { [w.ids[m.inB[0]]]: ['pivo'], [w.ids[m.inB[1]]]: ['fixo'] } }, w.tok[rater], OPEN);
  await w.call('PUT', '/api/rating', { matchupId: m.id, ratings: { [w.ids[m.inB[0]]]: ['maker'] } }, w.tok[m.inA[2]], OPEN);
  const count = async () => (await w.query('select count(*)::int as n from ratings where rater_id = $1', [w.ids[rater]]))[0].n;
  const keep = await w.call('POST', `/api/members/${w.ids[rater]}/reset-pin`, {}, w.tok['관리자A'], OPEN);
  assert.equal(keep.body.droppedRatings, 0);
  assert.equal(await count(), 2);
  const drop = await w.call('POST', `/api/members/${w.ids[rater]}/reset-pin`, { dropRatings: true }, w.tok['관리자A'], OPEN);
  assert.equal(drop.status, 200);
  assert.equal(drop.body.droppedRatings, 2);
  assert.equal(await count(), 0);
  const [{ n }] = await w.query('select count(*)::int as n from ratings');
  assert.equal(n, 1);
});
