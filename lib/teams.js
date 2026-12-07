import { AXES } from './traits.js';

export const MAX_PLAYERS = 20;
const SAME_TEAM_WEIGHT = 0.15;
const RESTARTS = 160;

export function teamSizes(n, k) {
  return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i >= k - (n % k) ? 1 : 0));
}

function combos(arr, k) {
  const out = []; const pick = [];
  (function go(st) {
    if (pick.length === k) { out.push(pick.slice()); return; }
    for (let i = st; i <= arr.length - (k - pick.length); i += 1) { pick.push(arr[i]); go(i + 1); pick.pop(); }
  })(0);
  return out;
}

const pairKey = (x, y) => (x < y ? `${x}|${y}` : `${y}|${x}`);

export function recommend(ids, prof, recentRosters, k, rng = Math.random) {
  if (ids.length > MAX_PLAYERS) throw new Error(`${MAX_PLAYERS}명까지만 계산할 수 있어요`);
  if (ids.length < k * 2) throw new Error(`${k * 2}명 이상 체크해 주세요`);
  const together = new Map();
  for (const r of recentRosters) {
    for (let i = 0; i < r.length; i += 1) for (let j = i + 1; j < r.length; j += 1) {
      const key = pairKey(r[i], r[j]); together.set(key, (together.get(key) || 0) + 1);
    }
  }
  const evaluate = (teams) => {
    const sums = teams.map((t) => {
      const s = Object.fromEntries(AXES.map((a) => [a, 0]));
      for (const id of t) for (const a of AXES) s[a] += prof[id][a];
      return s;
    });
    const diff = AXES.reduce((acc, a) => { const v = sums.map((s) => s[a]); return acc + Math.max(...v) - Math.min(...v); }, 0) / AXES.length;
    let rep = 0; let pairs = 0;
    for (const t of teams) for (let i = 0; i < t.length; i += 1) for (let j = i + 1; j < t.length; j += 1) {
      pairs += 1; rep += together.get(pairKey(t[i], t[j])) || 0;
    }
    return { teams, sums, diff, score: diff + SAME_TEAM_WEIGHT * (pairs ? rep / pairs : 0) };
  };

  let results;
  if (k === 2) {
    const n = ids.length; const half = Math.floor(n / 2);
    const firsts = n % 2 === 0 ? combos(ids.slice(1), half - 1).map((r) => [ids[0], ...r]) : combos(ids, half);
    results = firsts.map((a) => evaluate([a, ids.filter((id) => !a.includes(id))]));
  } else {
    const sizes = teamSizes(ids.length, k);
    const seen = new Map();
    for (let run = 0; run < RESTARTS; run += 1) {
      const sh = ids.slice();
      for (let i = sh.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [sh[i], sh[j]] = [sh[j], sh[i]]; }
      let teams = []; let at = 0;
      for (const sz of sizes) { teams.push(sh.slice(at, at + sz)); at += sz; }
      let cur = evaluate(teams); let improved = true;
      while (improved) {
        improved = false;
        for (let x = 0; x < k && !improved; x += 1) for (let y = x + 1; y < k && !improved; y += 1) {
          for (let i = 0; i < teams[x].length && !improved; i += 1) for (let j = 0; j < teams[y].length && !improved; j += 1) {
            const t2 = teams.map((t) => t.slice());
            [t2[x][i], t2[y][j]] = [t2[y][j], t2[x][i]];
            const c2 = evaluate(t2);
            if (c2.score < cur.score - 1e-12) { teams = t2; cur = c2; improved = true; }
          }
        }
      }
      const key = teams.map((t) => t.slice().sort().join(',')).sort().join('/');
      if (!seen.has(key)) seen.set(key, cur);
    }
    results = [...seen.values()];
  }
  results.sort((a, b) => a.score - b.score);
  return results.slice(0, 3);
}
