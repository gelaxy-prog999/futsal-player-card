import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAITS, TRAIT_IDS, AXES, COLORS, MAX_ROLES, MAX_SKILLS, checkPicks } from '../lib/traits.js';
import { praiseCounts, styleLine, axisShare } from '../lib/style.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} !== ${b}`);
const sum = (o) => Object.values(o).reduce((s, x) => s + x, 0);

test('TRAITS: 역할 5개(1개 고름) + 장점 8개, 주관적 항목 없음', () => {
  assert.deepEqual(TRAITS.filter((t) => t.grp === 'role').map((t) => [t.label, t.text]), [
    ['피니셔', '기회가 오면 골로 마무리해요'],
    ['피보', '앞에서 공을 받아 지키고 연결해요'],
    ['플레이메이커', '패스로 골 기회를 만들어요'],
    ['돌파형', '직접 몰고 수비를 뚫어요'],
    ['픽소', '뒤에서 막고 공격을 시작해요'],
  ]);
  assert.deepEqual(TRAITS.filter((t) => t.grp === 'skill').map((t) => t.text), [
    '슈팅이 정확해요', '1대1 돌파가 좋아요', '패스가 정확해요', '공간을 잘 봐요',
    '볼을 잘 뺏어요', '커버·위치 선정이 좋아요', '빨라요', '지치지 않아요',
  ]);
  assert.equal(TRAIT_IDS.size, 13);
  assert.equal(MAX_ROLES, 1);
  assert.equal(MAX_SKILLS, 2);
  for (const t of TRAITS) assert.ok(AXES.includes(t.axis), t.id);
  assert.ok(!TRAITS.some((t) => /매너|칭찬|분위기|골키퍼|선방|등지고/.test(t.text)));
  assert.deepEqual(AXES, ['att', 'hold', 'pass', 'drib', 'def', 'stam']);
  assert.deepEqual(new Set(TRAITS.filter((t) => t.grp === 'role').map((t) => t.axis)).size, 5);
  assert.deepEqual(COLORS.map((c) => c.id), ['blue', 'yellow', 'green']);
});

test('checkPicks: 역할 1개, 장점 2개까지', () => {
  assert.equal(checkPicks(['pivo', 'shoot', 'vision']), null);
  assert.equal(checkPicks([]), null);
  assert.match(checkPicks(['finisher', 'pivo']), /역할은 1개/);
  assert.match(checkPicks(['shoot', 'vision', 'pace']), /2개까지/);
  assert.match(checkPicks(['mood']), /올바르지/);
  assert.match(checkPicks(['shoot', 'shoot']), /올바르지/);
  assert.match(checkPicks('pivo'), /올바르지/);
});

test('praiseCounts: 대상별 집계와 평가해 준 사람 수', () => {
  const ratings = [
    { target_id: 1, traits: ['pivo', 'shoot'] },
    { target_id: 1, traits: ['shoot'] },
    { target_id: 2, traits: ['fixo'] },
  ];
  const { counts, raters } = praiseCounts(ratings, 1);
  assert.equal(counts.shoot, 2);
  assert.equal(counts.pivo, 1);
  assert.equal(counts.fixo, 0);
  assert.equal(raters, 2);
});

test('styleLine: 가장 많이 받은 역할 + 장점 1~2개', () => {
  assert.equal(styleLine({ finisher: 6, pivo: 3, vision: 5, steal: 1 }), '피니셔 · 장점: 공간을 잘 봐요');
  assert.equal(styleLine({ finisher: 2, pivo: 2, shoot: 3, pace: 3 }), '피니셔/피보 · 장점: 슈팅이 정확해요, 빨라요');
  assert.equal(styleLine({ fixo: 1 }), '픽소');
  assert.equal(styleLine({}), '아직 받은 평가가 없어요');
});

test('axisShare: 칭찬 없음 + 수비', () => {
  const s = axisShare({}, '수비');
  near(s.def, 0.5); for (const a of ['att', 'hold', 'drib', 'pass', 'stam']) near(s[a], 0.1);
});

test('axisShare: 칭찬 없음 + 포지션 없음 → 고름', () => {
  const s = axisShare({}, null);
  for (const a of AXES) near(s[a], 1 / 6);
});

test('axisShare: 칭찬 10개면 칭찬만', () => {
  const s = axisShare({ fixo: 4, steal: 6 }, '공격');
  near(s.def, 1); near(s.att, 0);
});

test('axisShare: 칭찬 5개, 어디든', () => {
  const s = axisShare({ cover: 2, shoot: 3 }, '어디든');
  near(s.def, 0.4); near(s.att, 0.6);
});

test('axisShare: 칭찬 2개는 포지션과 섞임', () => {
  const s = axisShare({ fixo: 2 }, '공격');
  near(s.def, 0.46); near(s.att, 0.3); near(s.drib, 0.06);
  near(sum(s), 1);
});
