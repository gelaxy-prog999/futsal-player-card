import { TRAITS, AXES } from './traits.js';

const POSITION_AXIS = { 공격: 'att', 수비: 'def', 측면: 'drib', 중앙: 'pass' };

export function praiseCounts(ratings, memberId) {
  const counts = Object.fromEntries(TRAITS.map((t) => [t.id, 0]));
  let raters = 0;
  for (const r of ratings) {
    if (String(r.target_id) !== String(memberId) || !r.traits || !r.traits.length) continue;
    raters += 1;
    for (const t of r.traits) if (t in counts) counts[t] += 1;
  }
  return { counts, raters };
}

export function styleLine(counts) {
  const c = (id) => counts[id] || 0;
  const vibe = TRAITS.filter((t) => t.grp === 'vibe' && c(t.id) > 0).sort((a, b) => c(b.id) - c(a.id));
  const play = TRAITS.filter((t) => t.grp === 'play' && c(t.id) > 0).sort((a, b) => c(b.id) - c(a.id));
  if (!vibe.length && !play.length) return '아직 받은 칭찬이 없어요';
  const parts = [];
  if (vibe[0]) parts.push(vibe[0].label);
  if (play[0]) parts.push(play[0].label);
  if (play[1] && c(play[1].id) >= c(play[0].id) * 0.7) parts.push(play[1].label);
  return parts.join(' · ');
}

function prior(position) {
  const axis = POSITION_AXIS[position];
  return Object.fromEntries(AXES.map((a) => [a, axis ? (a === axis ? 0.6 : 0.1) : 0.2]));
}

export function axisShare(counts, position) {
  const raw = Object.fromEntries(AXES.map((a) => [a, 0]));
  for (const t of TRAITS) if (t.axis) raw[t.axis] += counts[t.id] || 0;
  const total = Object.values(raw).reduce((s, x) => s + x, 0);
  const w = Math.min(1, total / 5);
  const base = prior(position);
  const out = {};
  for (const a of AXES) out[a] = (total ? raw[a] / total : 0) * w + base[a] * (1 - w);
  return out;
}
