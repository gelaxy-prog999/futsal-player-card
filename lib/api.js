// API 라우터. Vercel 함수와 로컬 개발 서버가 모두 이 handle()을 부른다.
import { migrate } from './db.js';
import { newToken, hashToken, hashPin4, memberByToken } from './auth.js';
import { checkPicks, COLORS, POSITIONS, FEET } from './traits.js';
import { praiseCounts, styleLine, axisShare } from './style.js';
import { withShortNames } from './names.js';
import { recommend, MAX_PLAYERS } from './teams.js';
import { windowState, ratingWindow, nextWednesday } from './window.js';

const COLOR_IDS = new Set(COLORS.map((c) => c.id));
const RECENT_MATCHUPS = 4;
const MISS_LIMIT = 8;
const JOKER_TEAM = -1; // 깍두기: 양팀을 번갈아 뛰는 팀원
const MISS_WINDOW_MIN = 10;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const ok = (body, extra = {}) => ({ status: 200, body, ...extra });

// 처음 설정 때 붙여 넣은 명단을 검사한다. 실제 이름은 저장소에 두지 않는다.
function readRoster(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 60) fail(400, '명단을 붙여 넣어 주세요');
  const roster = raw.map((r) => ({ name: cleanText(r && r.name), isAdmin: !!(r && r.isAdmin) }));
  if (roster.some((r) => !r.name)) fail(400, '이름이 비어 있는 줄이 있어요');
  if (new Set(roster.map((r) => r.name)).size !== roster.length) fail(400, '같은 이름이 두 번 들어 있어요');
  if (!roster.some((r) => r.isAdmin)) fail(400, '관리자를 한 명 이상 표시해 주세요');
  return roster;
}

const MATCHUP_COLS = 'id, match_date::text as match_date, start_time, team_count, status';

// ---------- 조회 도우미 ----------
async function countedRatings(query) {
  // 취소된 경기의 평가는 집계에서 뺀다
  return query(`select r.target_id, r.traits from ratings r join matchups m on m.id = r.matchup_id where m.status = 'confirmed'`);
}

async function playedMatchups(query, now) {
  const rows = await query(`select ${MATCHUP_COLS} from matchups where status = 'confirmed'`);
  return rows.filter((m) => ratingWindow(m.match_date, m.start_time).opensAt <= now).map((m) => m.id);
}

async function gamesByMember(query, now) {
  const played = await playedMatchups(query, now);
  if (!played.length) return {};
  const rows = await query('select member_id, count(*)::int as n from matchup_players where member_id is not null and matchup_id = any($1::int[]) group by member_id', [played]);
  return Object.fromEntries(rows.map((r) => [r.member_id, r.n]));
}

async function matchupTeams(query, matchupId) {
  const rows = await query(
    `select p.team_index, p.color, p.member_id, p.guest_name, p.number, m.name
       from matchup_players p left join members m on m.id = p.member_id
      where p.matchup_id = $1 order by p.team_index, p.id`, [matchupId]);
  const teams = [];
  let joker = null;
  for (const r of rows) {
    if (r.team_index === JOKER_TEAM) { joker = { id: r.member_id, name: r.name }; continue; }
    if (!teams[r.team_index]) teams[r.team_index] = { color: r.color, players: [] };
    teams[r.team_index].players.push(r.member_id == null
      ? { id: null, name: r.guest_name, number: null, guest: true }
      : { id: r.member_id, name: r.name, number: r.number, guest: false });
  }
  for (const t of teams) {
    t.players.sort((a, b) => (a.guest - b.guest) || ((a.number ?? 99) - (b.number ?? 99)));
  }
  return { teams: teams.filter(Boolean), joker };
}

async function getMatchup(query, id) {
  const rows = await query(`select ${MATCHUP_COLS} from matchups where id = $1`, [Number(id)]);
  if (!rows[0]) fail(404, '매치업을 찾을 수 없어요');
  return rows[0];
}

function cleanText(v, max = 30) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function pickProfile(body) {
  const out = {};
  if ('name' in body) {
    const name = cleanText(body.name);
    if (!name) fail(400, '이름을 입력해 주세요');
    out.name = name;
  }
  if ('position' in body) {
    if (body.position != null && !POSITIONS.includes(body.position)) fail(400, '포지션이 올바르지 않아요');
    out.position = body.position ?? null;
  }
  if ('foot' in body) {
    if (body.foot != null && !FEET.includes(body.foot)) fail(400, '주발이 올바르지 않아요');
    out.foot = body.foot ?? null;
  }
  if ('regular' in body) out.regular = !!body.regular;
  if ('isAdmin' in body) out.is_admin = !!body.isAdmin;
  if ('active' in body) out.active = !!body.active;
  return out;
}

// ---------- 라우트 ----------
const routes = [];
const route = (method, pattern, opts, fn) => routes.push({ method, re: new RegExp(`^${pattern}$`), ...opts, fn });

route('POST', '/api/setup', { auth: false }, async ({ query, body, setupKey }) => {
  if (setupKey && body.key !== setupKey) fail(403, '설정 키가 맞지 않아요');
  const roster = readRoster(body.roster);
  await migrate(query);
  const tokens = roster.map(() => newToken());
  // 한 문장으로 '처음 한 번'을 표시하고 명단을 넣는다. 동시에 두 번 와도 app_meta 기본키 때문에 하나만 성공한다.
  let inserted;
  try {
    inserted = await query(
      `with s as (insert into app_meta(key) values ('setup') on conflict do nothing returning 1)
       insert into members(name, is_admin, token_hash)
       select n, a, h from unnest($1::text[], $2::bool[], $3::text[]) as t(n, a, h) where exists (select 1 from s)
       returning name`,
      [roster.map((r) => r.name), roster.map((r) => !!r.isAdmin), tokens.map(hashToken)]);
  } catch (e) {
    inserted = [];
  }
  if (inserted.length !== roster.length) fail(403, '이미 설정이 끝났어요. 링크는 관리자에게 받아 주세요');
  return ok({ links: roster.map((r, i) => ({ name: r.name, isAdmin: !!r.isAdmin, token: tokens[i] })) });
});

route('POST', '/api/login', { auth: false }, async ({ query, body }) => {
  const me = await memberByToken(query, body && body.token);
  if (!me) fail(401, '링크가 맞지 않아요. 관리자에게 새 링크를 받아 주세요');
  return ok({ me: { id: me.id, name: me.name, isAdmin: me.is_admin, role: me.role } }, { setToken: body.token });
});

function readPinRole(body) {
  const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
  if (!/^\d{4}$/.test(pin)) fail(400, '전화번호 뒷자리 4자리를 숫자로 넣어 주세요');
  if (body.role !== 'player' && body.role !== 'manager') fail(400, '플레이어나 매니저를 골라 주세요');
  return { pin, role: body.role };
}

// 같은 곳(IP)에서 등록되지 않은 번호를 너무 많이 넣으면 잠시 막는다.
async function checkMisses(query, ip, now) {
  const rows = await query('select misses, window_start, locked_until from login_attempts where ip = $1', [ip || '?']);
  const r = rows[0];
  if (r && r.locked_until && new Date(r.locked_until) > now) fail(429, `번호를 너무 많이 넣었어요. ${MISS_WINDOW_MIN}분 뒤 다시 해 주세요`);
}
async function addMiss(query, ip, now) {
  const key = ip || '?';
  const rows = await query('select misses, window_start from login_attempts where ip = $1', [key]);
  const r = rows[0];
  const fresh = !r || now - new Date(r.window_start) > MISS_WINDOW_MIN * 60000;
  const misses = fresh ? 1 : r.misses + 1;
  const start = fresh ? now : new Date(r.window_start);
  const lock = misses >= MISS_LIMIT ? new Date(now.getTime() + MISS_WINDOW_MIN * 60000) : null;
  await query(
    `insert into login_attempts(ip, misses, window_start, locked_until) values ($1, $2, $3, $4)
     on conflict (ip) do update set misses = excluded.misses, window_start = excluded.window_start, locked_until = excluded.locked_until`,
    [key, lock ? 0 : misses, lock ? now : start, lock]);
}

async function startSession(query, m, role) {
  const token = newToken();
  await query('insert into sessions(token_hash, member_id, role) values ($1, $2, $3)', [hashToken(token), m.id, role]);
  const manager = role === 'manager' && m.is_admin;
  return { me: { id: m.id, name: m.name, isAdmin: manager, role: manager ? 'manager' : 'player' }, token };
}

route('POST', '/api/login4', { auth: false }, async ({ query, body, now, ip }) => {
  const { pin, role } = readPinRole(body);
  await checkMisses(query, ip, now);
  const rows = await query('select id, name, is_admin from members where active and pin4_hash = $1', [hashPin4(pin)]);
  const m = rows[0];
  if (m) {
    if (role === 'manager' && !m.is_admin) fail(403, '매니저로 지정된 분만 들어올 수 있어요. 플레이어로 들어와 주세요');
    const s = await startSession(query, m, role);
    return ok({ me: s.me }, { setToken: s.token });
  }
  await addMiss(query, ip, now);
  const names = await query(
    `select id, name from members where active and pin4_hash is null ${role === 'manager' ? 'and is_admin' : ''} order by name`);
  return ok({ needName: true, names: withShortNames(names) });
});

route('POST', '/api/register4', { auth: false }, async ({ query, body, now, ip }) => {
  const { pin, role } = readPinRole(body);
  await checkMisses(query, ip, now);
  const rows = await query('select id, name, is_admin, pin4_hash from members where active and id = $1', [Number(body.id)]);
  const m = rows[0];
  if (!m) fail(400, '이름을 다시 골라 주세요');
  if (role === 'manager' && !m.is_admin) fail(403, '매니저로 지정된 분만 들어올 수 있어요');
  if (m.pin4_hash) fail(409, '이미 번호를 등록한 이름이에요. 번호가 기억나지 않으면 매니저에게 초기화를 부탁해 주세요');
  const h = hashPin4(pin);
  const taken = await query('select id from members where pin4_hash = $1', [h]);
  if (taken.length) fail(409, '이미 다른 팀원이 쓰는 번호예요. 매니저에게 알려 주세요');
  try {
    await query('update members set pin4_hash = $2 where id = $1 and pin4_hash is null', [m.id, h]);
  } catch (e) {
    fail(409, '이미 다른 팀원이 쓰는 번호예요. 매니저에게 알려 주세요');
  }
  const s = await startSession(query, m, role);
  return ok({ me: s.me, firstTime: true }, { setToken: s.token });
});

route('POST', '/api/logout', {}, async ({ query, token }) => {
  await query('delete from sessions where token_hash = $1', [hashToken(token)]);
  return ok({}, { clearToken: true });
});

route('GET', '/api/me', {}, async ({ me }) => ok({ me: { id: me.id, name: me.name, isAdmin: me.is_admin, role: me.role } }));

route('GET', '/api/members', {}, async ({ query, now }) => {
  const rows = await query('select id, name, position, foot, regular, is_admin from members where active order by id');
  const ratings = await countedRatings(query);
  const games = await gamesByMember(query, now);
  return ok({
    members: rows.map((m) => ({
      id: m.id, name: m.name, position: m.position, foot: m.foot, regular: m.regular, isAdmin: m.is_admin,
      games: games[m.id] || 0, styleLine: styleLine(praiseCounts(ratings, m.id).counts),
    })),
  });
});

route('GET', '/api/members/(\\d+)/card', {}, async ({ query, now, params }) => {
  const id = Number(params[0]);
  const rows = await query('select id, name, position, foot, regular, is_admin, active from members where id = $1', [id]);
  if (!rows[0]) fail(404, '팀원을 찾을 수 없어요');
  const m = rows[0];
  const { counts, raters } = praiseCounts(await countedRatings(query), id);
  const games = (await gamesByMember(query, now))[id] || 0;
  let current = null;
  const cur = await query(
    `select mu.id, mu.match_date::text as match_date, mu.start_time, p.color, p.number
       from matchups mu join matchup_players p on p.matchup_id = mu.id
      where mu.status = 'confirmed' and p.member_id = $1 order by mu.match_date desc, mu.id desc limit 1`, [id]);
  if (cur[0] && ratingWindow(cur[0].match_date, cur[0].start_time).closesAt > now) {
    current = { color: cur[0].color, number: cur[0].number, matchDate: cur[0].match_date };
  }
  return ok({
    member: { id: m.id, name: m.name, position: m.position, foot: m.foot, regular: m.regular, isAdmin: m.is_admin, active: m.active },
    counts, raters, games, styleLine: styleLine(counts), current,
  });
});

route('GET', '/api/rating', {}, async ({ query, me, now }) => {
  const rows = await query(`select ${MATCHUP_COLS} from matchups order by match_date desc, id desc limit 1`);
  if (!rows[0]) return ok({ matchup: null });
  const mu = rows[0];
  const { teams, joker } = await matchupTeams(query, mu.id);
  const members = [...teams.flatMap((t) => t.players).filter((p) => !p.guest), ...(joker ? [joker] : [])];
  const registered = members.some((p) => p.id === me.id);
  const activeRows = await query('select id from members where active');
  const active = new Set(activeRows.map((r) => r.id));
  const mineRows = registered ? await query('select target_id, traits from ratings where matchup_id = $1 and rater_id = $2', [mu.id, me.id]) : [];
  const { opensAt, closesAt } = ratingWindow(mu.match_date, mu.start_time);
  return ok({
    matchup: { id: mu.id, date: mu.match_date, startTime: mu.start_time, teams, joker, opensAt: opensAt.toISOString(), closesAt: closesAt.toISOString() },
    state: windowState(mu, now),
    registered,
    targets: registered ? members.filter((p) => p.id !== me.id && active.has(p.id)).map((p) => ({ id: p.id, name: p.name })) : [],
    mine: Object.fromEntries(mineRows.map((r) => [r.target_id, r.traits])),
  });
});

route('PUT', '/api/rating', {}, async ({ query, me, body, now }) => {
  const mu = await getMatchup(query, body && body.matchupId);
  const state = windowState(mu, now);
  if (state !== 'open') fail(409, '평가 기간이 아니에요');
  const players = await query('select p.member_id, m.active from matchup_players p join members m on m.id = p.member_id where p.matchup_id = $1', [mu.id]);
  const inMatch = new Map(players.map((p) => [p.member_id, p.active]));
  if (!inMatch.has(me.id)) fail(403, '이번 매치업에 등록되지 않아서 평가할 수 없어요');
  const ratings = body.ratings;
  if (!ratings || typeof ratings !== 'object' || Array.isArray(ratings)) fail(400, '평가 내용이 없어요');
  const entries = Object.entries(ratings).map(([k, v]) => [Number(k), v]);
  for (const [target, traits] of entries) {
    if (!Number.isInteger(target) || target === me.id || !inMatch.get(target)) fail(400, '평가할 수 없는 사람이 들어 있어요');
    const bad = checkPicks(traits);
    if (bad) fail(400, bad);
  }
  for (const [target, traits] of entries) {
    if (traits.length === 0) {
      await query('delete from ratings where matchup_id = $1 and rater_id = $2 and target_id = $3', [mu.id, me.id, target]);
    } else {
      await query(
        `insert into ratings(matchup_id, rater_id, target_id, traits) values ($1, $2, $3, $4)
         on conflict (matchup_id, rater_id, target_id) do update set traits = excluded.traits, updated_at = now()`,
        [mu.id, me.id, target, traits]);
    }
  }
  return ok({ saved: entries.filter(([, t]) => t.length).length });
});

// ---------- 관리자 ----------
route('POST', '/api/members', { admin: true }, async ({ query, body }) => {
  const p = pickProfile({ name: '', ...body });
  const token = newToken();
  const [m] = await query(
    'insert into members(name, position, foot, regular, is_admin, token_hash) values ($1, $2, $3, $4, $5, $6) returning id, name',
    [p.name, p.position ?? null, p.foot ?? null, p.regular ?? false, p.is_admin ?? false, hashToken(token)]);
  return ok({ member: m, token });
});

route('PATCH', '/api/members/(\\d+)', { admin: true }, async ({ query, body, params }) => {
  const id = Number(params[0]);
  const p = pickProfile(body || {});
  const keys = Object.keys(p);
  if (!keys.length) fail(400, '바꿀 내용이 없어요');
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  const rows = await query(`update members set ${sets} where id = $1 returning id`, [id, ...keys.map((k) => p[k])]);
  if (!rows[0]) fail(404, '팀원을 찾을 수 없어요');
  return ok({ id });
});

route('POST', '/api/members/(\\d+)/reissue', { admin: true }, async ({ query, params }) => {
  const token = newToken();
  const rows = await query('update members set token_hash = $2 where id = $1 returning id', [Number(params[0]), hashToken(token)]);
  if (!rows[0]) fail(404, '팀원을 찾을 수 없어요');
  await query('delete from sessions where member_id = $1', [rows[0].id]);
  return ok({ token });
});

route('POST', '/api/members/(\\d+)/reset-pin', { admin: true }, async ({ query, params, body }) => {
  const rows = await query('update members set pin4_hash = null where id = $1 returning id', [Number(params[0])]);
  if (!rows[0]) fail(404, '팀원을 찾을 수 없어요');
  await query('delete from sessions where member_id = $1', [rows[0].id]);
  let droppedRatings = 0;
  if (body && body.dropRatings === true) {
    // 가장 최근 매치업(이번 주)에 이 이름으로 남긴 평가만 지운다
    const gone = await query(
      `delete from ratings where rater_id = $1 and matchup_id = (
         select id from matchups where status <> 'cancelled' order by match_date desc, id desc limit 1)
       returning target_id`, [rows[0].id]);
    droppedRatings = gone.length;
  }
  return ok({ id: rows[0].id, droppedRatings });
});

route('GET', '/api/admin/members', { admin: true }, async ({ query }) => {
  const rows = await query('select id, name, position, foot, regular, is_admin, active, pin4_hash is not null as has_pin from members order by id');
  return ok({ members: rows.map((m) => ({ id: m.id, name: m.name, position: m.position, foot: m.foot, regular: m.regular, isAdmin: m.is_admin, active: m.active, hasPin: m.has_pin })) });
});

route('POST', '/api/recommend', { admin: true }, async ({ query, body, rng }) => {
  const teamCount = Number(body && body.teamCount);
  if (teamCount !== 2 && teamCount !== 3) fail(400, '2팀이나 3팀만 고를 수 있어요');
  if (!Array.isArray(body.memberIds || []) || !Array.isArray(body.guests || [])) fail(400, '출석 정보가 올바르지 않아요');
  let memberIds = [...new Set((body.memberIds || []).map(Number))];
  const guests = (body.guests || []).map((g) => cleanText(g) || '용병');
  if (memberIds.length + guests.length > MAX_PLAYERS) fail(400, `${MAX_PLAYERS}명까지만 계산할 수 있어요`);
  let joker = null;
  if (body.jokerId != null) {
    const jid = Number(body.jokerId);
    if (!memberIds.includes(jid)) fail(400, '깍두기는 출석한 팀원 중에서 골라 주세요');
    memberIds = memberIds.filter((x) => x !== jid);
    const jr = await query('select id, name from members where id = $1 and active', [jid]);
    if (!jr[0]) fail(400, '없는 팀원이에요');
    joker = { id: jr[0].id, name: jr[0].name };
  }
  const total = memberIds.length + guests.length;
  if (total % teamCount !== 0) fail(400, `팀에 들어갈 인원이 ${total}명이라 ${teamCount}팀으로 똑같이 나눌 수 없어요. 용병을 추가하거나 깍두기를 정해 주세요`);
  const rows = memberIds.length ? await query('select id, name, position from members where active and id = any($1::int[])', [memberIds]) : [];
  if (rows.length !== memberIds.length) fail(400, '없는 팀원이 들어 있어요');
  const ratings = await countedRatings(query);
  const prof = {}; const names = {};
  for (const m of rows) { prof[String(m.id)] = axisShare(praiseCounts(ratings, m.id).counts, m.position); names[String(m.id)] = m.name; }
  guests.forEach((g, i) => { prof[`g${i}`] = axisShare({}, null); names[`g${i}`] = g; });
  const recent = await query(`select id from matchups where status = 'confirmed' order by match_date desc, id desc limit ${RECENT_MATCHUPS}`);
  const recentRosters = [];
  for (const r of recent) {
    const ps = await query('select team_index, member_id from matchup_players where matchup_id = $1 and member_id is not null and team_index >= 0', [r.id]);
    const by = {};
    for (const p of ps) (by[p.team_index] ||= []).push(String(p.member_id));
    recentRosters.push(...Object.values(by));
  }
  let cands;
  try {
    cands = recommend(Object.keys(prof), prof, recentRosters, teamCount, rng);
  } catch (e) {
    fail(400, e.message);
  }
  return ok({
    joker,
    candidates: cands.map((c) => ({
      balancePct: Math.max(0, Math.round(100 - c.diff * 100)),
      sums: c.sums,
      teams: c.teams.map((t) => ({
        players: t.map((id) => (id.startsWith('g') ? { id: null, name: names[id], guest: true } : { id: Number(id), name: names[id], guest: false })),
      })),
    })),
  });
});

route('POST', '/api/matchups', { admin: true }, async ({ query, body, now }) => {
  const teams = body && body.teams;
  if (!Array.isArray(teams) || (teams.length !== 2 && teams.length !== 3)) fail(400, '2팀이나 3팀으로 나눠 주세요');
  const colors = teams.map((t) => t.color);
  if (colors.some((c) => !COLOR_IDS.has(c)) || new Set(colors).size !== colors.length) fail(400, '팀 색이 겹치거나 올바르지 않아요');
  const seen = new Set();
  for (const t of teams) {
    if (!Array.isArray(t.players) || !t.players.length) fail(400, '빈 팀이 있어요');
    for (const p of t.players) {
      if (p.id == null) { if (!cleanText(p.guest)) fail(400, '용병 이름이 비어 있어요'); continue; }
      const id = Number(p.id);
      if (seen.has(id)) fail(400, '같은 팀원이 두 번 들어 있어요');
      seen.add(id);
    }
  }
  const sizes = teams.map((t) => t.players.length);
  if (new Set(sizes).size !== 1) fail(400, '팀 인원이 같아야 해요. 용병을 추가하거나 깍두기를 정해 주세요');
  let jokerId = null;
  if (body.joker && body.joker.id != null) {
    jokerId = Number(body.joker.id);
    if (seen.has(jokerId)) fail(400, '깍두기는 팀에 넣지 않아요');
    seen.add(jokerId);
  }
  if (seen.size) {
    const rows = await query('select id from members where active and id = any($1::int[])', [[...seen]]);
    if (rows.length !== seen.size) fail(400, '없는 팀원이 들어 있어요');
  }
  const date = body.date || nextWednesday(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, '날짜가 올바르지 않아요');
  const startTime = body.startTime || '20:00';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) fail(400, '시작 시각이 올바르지 않아요');
  const clash = await query("select id from matchups where match_date = $1 and status = 'confirmed'", [date]);
  if (clash.length) fail(409, '그날은 이미 확정된 매치업이 있어요');
  const [mu] = await query('insert into matchups(match_date, start_time, team_count) values ($1, $2, $3) returning id', [date, startTime, teams.length]);
  for (let ti = 0; ti < teams.length; ti += 1) {
    let num = 0;
    for (const p of teams[ti].players) {
      if (p.id == null) {
        await query('insert into matchup_players(matchup_id, team_index, color, guest_name) values ($1, $2, $3, $4)', [mu.id, ti, teams[ti].color, cleanText(p.guest)]);
      } else {
        num += 1;
        await query('insert into matchup_players(matchup_id, team_index, color, member_id, number) values ($1, $2, $3, $4, $5)', [mu.id, ti, teams[ti].color, Number(p.id), num]);
      }
    }
  }
  if (jokerId != null) {
    await query('insert into matchup_players(matchup_id, team_index, color, member_id) values ($1, $2, $3, $4)', [mu.id, JOKER_TEAM, 'joker', jokerId]);
  }
  return ok({ matchup: { id: mu.id, date, startTime } });
});

route('PATCH', '/api/matchups/(\\d+)/numbers', { admin: true }, async ({ query, body, params }) => {
  const mu = await getMatchup(query, params[0]);
  const rows = await query('select member_id, team_index, number from matchup_players where matchup_id = $1 and member_id is not null', [mu.id]);
  const next = new Map(rows.map((r) => [r.member_id, { team: r.team_index, number: r.number }]));
  for (const [k, v] of Object.entries((body && body.numbers) || {})) {
    const id = Number(k); const n = Number(v);
    if (!next.has(id)) fail(400, '이 매치업에 없는 팀원이에요');
    if (next.get(id).team === JOKER_TEAM) fail(400, '깍두기는 번호가 없어요');
    if (!Number.isInteger(n) || n < 1 || n > MAX_PLAYERS) fail(400, '번호는 1 이상이어야 해요');
    next.get(id).number = n;
  }
  const byTeam = {};
  for (const { team, number } of next.values()) {
    if (team === JOKER_TEAM) continue;
    byTeam[team] ||= new Set();
    if (byTeam[team].has(number)) fail(400, '번호가 겹쳐요. 한 팀 안에서는 번호가 달라야 해요');
    byTeam[team].add(number);
  }
  for (const [id, { team, number }] of next) if (team !== JOKER_TEAM) await query('update matchup_players set number = $3 where matchup_id = $1 and member_id = $2', [mu.id, id, number]);
  return ok({ id: mu.id });
});

route('POST', '/api/matchups/(\\d+)/cancel', { admin: true }, async ({ query, params }) => {
  const mu = await getMatchup(query, params[0]);
  await query("update matchups set status = 'cancelled' where id = $1", [mu.id]);
  return ok({ id: mu.id });
});

route('DELETE', '/api/matchups/(\\d+)', { admin: true }, async ({ query, body, params }) => {
  const mu = await getMatchup(query, params[0]);
  const [{ n }] = await query('select count(*)::int as n from ratings where matchup_id = $1', [mu.id]);
  if (n > 0 && !(body && body.confirm)) fail(409, `평가가 이미 ${n}건 들어와 있어요. 지우면 평가도 함께 사라져요`);
  await query('delete from matchups where id = $1', [mu.id]);
  return ok({ id: mu.id });
});

// ---------- 진입점 ----------
const migrated = new WeakSet();
async function ensureSchema(query) {
  if (migrated.has(query)) return;
  await migrate(query);
  migrated.add(query);
}

export async function handle({ query, method, path, body, token, now = new Date(), rng = Math.random, setupKey = null, ip = null }) {
  try {
    const r = routes.find((x) => x.method === method && x.re.test(path));
    if (!r) fail(404, '없는 주소예요');
    const params = path.match(r.re).slice(1);
    await ensureSchema(query);
    let me = null;
    if (r.auth !== false) {
      me = await memberByToken(query, token);
      if (!me) fail(401, '개인 링크로 다시 들어와 주세요');
      if (r.admin && !me.is_admin) fail(403, '관리자만 할 수 있어요');
    }
    return await r.fn({ query, body: body || {}, me, now, rng, params, setupKey, ip, token });
  } catch (e) {
    if (e instanceof HttpError) return { status: e.status, body: { error: e.message } };
    if (e && e.code === '42P01') return { status: 401, body: { error: '아직 처음 설정 전이에요. 관리자에게 문의해 주세요' } };
    console.error(e);
    return { status: 500, body: { error: '서버에서 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요' } };
  }
}
