import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAITS, TRAIT_IDS, AXES, COLORS, PAIRS, MAX_SKILLS, checkPicks } from '../lib/traits.js';
import { praiseCounts, styleLine, axisShare } from '../lib/style.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} !== ${b}`);
const sum = (o) => Object.values(o).reduce((s, x) => s + x, 0);

test('TRAITS: 성향 2쌍 + 장점 8개, 주관적 항목 없음', () => {
  assert.deepEqual(PAIRS.map((p) => [p.name, p.left, p.right]), [['위치', 'fwd', 'back'], ['볼 처리', 'dribbler', 'passer']]);
  assert.deepEqual(TRAITS.filter((t) => t.grp === 'lean').map((t) => t.label), ['공격형', '수비형', '드리블러', '패서']);
  assert.deepEqual(TRAITS.filter((t) => t.grp === 'skill').map((t) => t.text), [
    '슈팅이 정확해요', '1대1 돌파가 좋아요', '패스가 정확해요', '공간을 잘 봐요',
    '볼을 잘 뺏어요', '커버·위치 선정이 좋아요', '빨라요', '지치지 않아요',
  ]);
  assert.equal(TRAIT_IDS.size, 12);
  assert.equal(MAX_SKILLS, 2);
  for (const t of TRAITS) assert.ok(AXES.includes(t.axis), t.id);
  assert.ok(!TRAITS.some((t) => /매너|칭찬|분위기|골키퍼|선방/.test(t.text)));
  assert.deepEqual(AXES, ['att', 'def', 'drib', 'pass', 'stam']);
  assert.deepEqual(COLORS.map((c) => c.id), ['blue', 'yellow', 'green']);
});

test('checkPicks: 쌍마다 하나, 장점 2개까지', () => {
  assert.equal(checkPicks(['fwd', 'passer', 'shoot', 'vision']), null);
  assert.equal(checkPicks([]), null);
  assert.match(checkPicks(['fwd', 'back']), /하나만/);
  assert.match(checkPicks(['shoot', 'vision', 'pace']), /2개까지/);
  assert.match(checkPicks(['mood']), /올바르지/);
  assert.match(checkPicks(['shoot', 'shoot']), /올바르지/);
  assert.match(checkPicks('fwd'), /올바르지/);
});

test('praiseCounts: 대상별 집계와 평가해 준 사람 수', () => {
  const ratings = [
    { target_id: 1, traits: ['fwd', 'shoot'] },
    { target_id: 1, traits: ['shoot'] },
    { target_id: 2, traits: ['back'] },
  ];
  const { counts, raters } = praiseCounts(ratings, 1);
  assert.equal(counts.shoot, 2);
  assert.equal(counts.fwd, 1);
  assert.equal(counts.back, 0);
  assert.equal(raters, 2);
});

test('styleLine: 쌍은 많이 받은 쪽, 장점은 1~2개', () => {
  assert.equal(styleLine({ fwd: 7, back: 3, passer: 4, vision: 5, steal: 1 }), '공격형 · 패서 · 장점: 공간을 잘 봐요');
  assert.equal(styleLine({ fwd: 2, back: 2, shoot: 3, pace: 3 }), '장점: 슈팅이 정확해요, 빨라요');
  assert.equal(styleLine({ back: 1 }), '수비형');
  assert.equal(styleLine({}), '아직 받은 평가가 없어요');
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
  const s = axisShare({ back: 4, steal: 6 }, '공격');
  near(s.def, 1); near(s.att, 0);
});

test('axisShare: 칭찬 5개, 어디든', () => {
  const s = axisShare({ cover: 2, shoot: 3 }, '어디든');
  near(s.def, 0.4); near(s.att, 0.6);
});

test('axisShare: 칭찬 2개는 포지션과 섞임', () => {
  const s = axisShare({ back: 2 }, '공격');
  near(s.def, 0.46); near(s.att, 0.36); near(s.drib, 0.06);
  near(sum(s), 1);
});
