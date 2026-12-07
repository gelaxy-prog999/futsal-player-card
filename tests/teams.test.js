import test from 'node:test';
import assert from 'node:assert/strict';
import { teamSizes, recommend } from '../lib/teams.js';
import { AXES } from '../lib/traits.js';

function vec(axis) { return Object.fromEntries(AXES.map((a) => [a, a === axis ? 1 : 0])); }
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a += 0x6d2b79f5; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const key = (t) => [...t].sort().join(',');

test('teamSizes', () => {
  assert.deepEqual(teamSizes(12, 2), [6, 6]);
  assert.deepEqual(teamSizes(13, 2), [6, 7]);
  assert.deepEqual(teamSizes(18, 3), [6, 6, 6]);
  assert.deepEqual(teamSizes(17, 3), [5, 6, 6]);
});

test('2팀: 공격형 6·수비형 6은 3명씩 나뉜다', () => {
  const ids = []; const prof = {};
  for (let i = 0; i < 6; i += 1) { ids.push('a' + i); prof['a' + i] = vec('att'); }
  for (let i = 0; i < 6; i += 1) { ids.push('d' + i); prof['d' + i] = vec('def'); }
  const out = recommend(ids, prof, [], 2);
  assert.equal(out.length, 3);
  assert.equal(out[0].diff, 0);
  for (const t of out[0].teams) assert.equal(t.filter((id) => id.startsWith('a')).length, 3);
  for (let i = 1; i < out.length; i += 1) assert.ok(out[i - 1].score <= out[i].score);
});

test('2팀: 13명은 6·7', () => {
  const ids = Array.from({ length: 13 }, (_, i) => 'p' + i);
  const prof = Object.fromEntries(ids.map((id) => [id, vec('pass')]));
  const out = recommend(ids, prof, [], 2);
  assert.deepEqual(out[0].teams.map((t) => t.length).sort(), [6, 7]);
});

test('3팀: 유형별 2명씩', () => {
  const ids = []; const prof = {};
  for (const ax of ['att', 'def', 'drib']) for (let i = 0; i < 6; i += 1) { ids.push(ax + i); prof[ax + i] = vec(ax); }
  const out = recommend(ids, prof, [], 3, seeded(7));
  assert.ok(out[0].diff < 1e-9);
  for (const t of out[0].teams) {
    assert.equal(t.length, 6);
    for (const ax of ['att', 'def', 'drib']) assert.equal(t.filter((id) => id.startsWith(ax)).length, 2);
  }
});

test('같은 팀 감점: 지난 경기 그대로는 추천되지 않음', () => {
  const ids = Array.from({ length: 12 }, (_, i) => 'p' + i);
  const prof = Object.fromEntries(ids.map((id) => [id, vec('pass')]));
  const last = ids.slice(0, 6);
  const out = recommend(ids, prof, [last, ids.slice(6)], 2);
  for (const c of out) for (const t of c.teams) assert.notEqual(key(t), key(last));
});

test('21명은 오류', () => {
  const ids = Array.from({ length: 21 }, (_, i) => 'p' + i);
  const prof = Object.fromEntries(ids.map((id) => [id, vec('pass')]));
  assert.throws(() => recommend(ids, prof, [], 2), /20/);
});
