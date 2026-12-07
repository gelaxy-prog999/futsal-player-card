import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAITS, TRAIT_IDS, AXES, COLORS } from '../lib/traits.js';
import { praiseCounts, styleLine, axisShare } from '../lib/style.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} !== ${b}`);
const sum = (o) => Object.values(o).reduce((s, x) => s + x, 0);

test('TRAITS: 13개, 성향 6·플레이 7, 설계안 문구', () => {
  assert.equal(TRAITS.length, 13);
  assert.equal(TRAITS.filter((t) => t.grp === 'vibe').length, 6);
  assert.equal(TRAITS.filter((t) => t.grp === 'play').length, 7);
  assert.equal(TRAIT_IDS.size, 13);
  assert.deepEqual(TRAITS.map((t) => t.text), [
    '분위기를 좋게 만들어요', '이타적인 플레이를 해요', '매너가 좋아요', '열심히 뛰어요', '칭찬을 많이 해요', '다음에도 같이 차고 싶어요',
    '수비를 잘 해요', '패스를 잘 해요', '경기 조율을 잘 해요', '공격을 잘 해요', '골을 잘 넣어요', '드리블을 잘 해요', '체력이 좋아요',
  ]);
  assert.deepEqual(AXES, ['att', 'def', 'drib', 'pass', 'stam']);
  assert.deepEqual(COLORS.map((c) => c.id), ['blue', 'yellow', 'green']);
});

test('praiseCounts: 대상별 집계와 평가해 준 사람 수', () => {
  const ratings = [
    { target_id: 1, traits: ['mood', 'def'] },
    { target_id: 1, traits: ['def'] },
    { target_id: 2, traits: ['att'] },
  ];
  const { counts, raters } = praiseCounts(ratings, 1);
  assert.equal(counts.def, 2);
  assert.equal(counts.mood, 1);
  assert.equal(counts.att, 0);
  assert.equal(raters, 2);
});

test('styleLine', () => {
  assert.equal(styleLine({ mood: 5, def: 4, pass: 3 }), '분위기 메이커 · 수비의 벽 · 패서');
  assert.equal(styleLine({ mood: 5, def: 10, pass: 6 }), '분위기 메이커 · 수비의 벽');
  assert.equal(styleLine({ att: 2 }), '공격수');
  assert.equal(styleLine({}), '아직 받은 칭찬이 없어요');
});

test('axisShare: 칭찬 없음 + 수비', () => {
  const s = axisShare({}, '수비');
  near(s.def, 0.6); near(s.att, 0.1); near(s.drib, 0.1); near(s.pass, 0.1); near(s.stam, 0.1);
});

test('axisShare: 칭찬 없음 + 포지션 없음 → 고름', () => {
  const s = axisShare({}, null);
  for (const a of AXES) near(s[a], 0.2);
});

test('axisShare: 칭찬 10개면 칭찬만', () => {
  const s = axisShare({ def: 10 }, '공격');
  near(s.def, 1); near(s.att, 0);
});

test('axisShare: 칭찬 5개, 어디든', () => {
  const s = axisShare({ def: 2, goal: 3 }, '어디든');
  near(s.def, 0.4); near(s.att, 0.6);
});

test('axisShare: 칭찬 2개는 포지션과 섞임', () => {
  const s = axisShare({ def: 2 }, '공격');
  near(s.def, 0.46); near(s.att, 0.36); near(s.drib, 0.06);
  near(sum(s), 1);
});
