import test from 'node:test';
import assert from 'node:assert/strict';
import { ratingWindow, windowState, nextWednesday } from '../lib/window.js';

const m = (over = {}) => ({ match_date: '2026-12-09', start_time: '20:00', status: 'confirmed', ...over });

test('ratingWindow: 수요일 20시 경기', () => {
  const w = ratingWindow('2026-12-09', '20:00');
  assert.equal(w.opensAt.toISOString(), '2026-12-09T13:00:00.000Z');
  assert.equal(w.closesAt.toISOString(), '2026-12-11T15:00:00.000Z');
});

test('ratingWindow: 19시 30분 시작', () => {
  assert.equal(ratingWindow('2026-12-09', '19:30').opensAt.toISOString(), '2026-12-09T12:30:00.000Z');
});

test('windowState 경계', () => {
  assert.equal(windowState(m(), new Date('2026-12-09T12:59:59Z')), 'before');
  assert.equal(windowState(m(), new Date('2026-12-09T13:00:00Z')), 'open');
  assert.equal(windowState(m(), new Date('2026-12-11T14:59:59Z')), 'open');
  assert.equal(windowState(m(), new Date('2026-12-11T15:00:00Z')), 'closed');
  assert.equal(windowState(m({ status: 'cancelled' }), new Date('2026-12-09T14:00:00Z')), 'cancelled');
});

test('windowState: DB가 돌려준 Date 객체 날짜도 처리', () => {
  assert.equal(windowState(m({ match_date: new Date('2026-12-09T00:00:00Z') }), new Date('2026-12-09T13:00:00Z')), 'open');
});

test('nextWednesday', () => {
  assert.equal(nextWednesday(new Date('2026-12-07T03:00:00Z')), '2026-12-09');
  assert.equal(nextWednesday(new Date('2026-12-09T10:59:00Z')), '2026-12-09');
  assert.equal(nextWednesday(new Date('2026-12-09T11:00:00Z')), '2026-12-16');
  assert.equal(nextWednesday(new Date('2026-12-09T16:00:00Z')), '2026-12-16');
});
