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
  const parts = [];
  const roles = TRAITS.filter((t) => t.grp === 'role' && c(t.id) > 0);
  const best = Math.max(0, ...roles.map((t) => c(t.id)));
  const topRoles = roles.filter((t) => c(t.id) === best).slice(0, 2);
  if (topRoles.length) parts.push(topRoles.map((t) => t.label).join('/'));
  const skills = TRAITS.filter((t) => t.grp === 'skill' && c(t.id) > 0).sort((a, b) => c(b.id) - c(a.id));
  if (skills.length) {
    const top = [skills[0]];
    if (skills[1] && c(skills[1].id) >= c(skills[0].id) * 0.7) top.push(skills[1]);
    parts.push('장점: ' + top.map((t) => t.text).join(', '));
  }
  return parts.length ? parts.join(' · ') : '아직 받은 평가가 없어요';
}

function prior(position) {
  const axis = POSITION_AXIS[position];
  return Object.fromEntries(AXES.map((a) => [a, axis ? (a === axis ? 0.5 : 0.1) : 1 / AXES.length]));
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
