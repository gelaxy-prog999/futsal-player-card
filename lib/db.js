// DB 접근: query(sql, params) → rows. 운영은 Neon, 테스트는 PGlite.
const SCHEMA = [
  `create table if not exists app_meta (key text primary key, created_at timestamptz not null default now())`,
  `create table if not exists members (
    id serial primary key,
    name text not null,
    position text,
    foot text,
    regular boolean not null default false,
    is_admin boolean not null default false,
    active boolean not null default true,
    token_hash text unique,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists matchups (
    id serial primary key,
    match_date date not null,
    start_time text not null default '20:00',
    team_count int not null check (team_count in (2, 3)),
    status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
    created_at timestamptz not null default now()
  )`,
  `create table if not exists matchup_players (
    id serial primary key,
    matchup_id int not null references matchups(id) on delete cascade,
    team_index int not null,
    color text not null,
    member_id int references members(id),
    guest_name text,
    number int,
    check ((member_id is null) <> (guest_name is null))
  )`,
  `create table if not exists ratings (
    matchup_id int not null references matchups(id) on delete cascade,
    rater_id int not null references members(id),
    target_id int not null references members(id),
    traits text[] not null,
    updated_at timestamptz not null default now(),
    primary key (matchup_id, rater_id, target_id)
  )`,
  // 이름 + 전화번호 뒷자리 4자리 로그인 (2026-12-07 추가)
  `alter table members add column if not exists pin_hash text`,
  `alter table members add column if not exists pin_fail int not null default 0`,
  `alter table members add column if not exists pin_locked_until timestamptz`,
  `create table if not exists sessions (
    token_hash text primary key,
    member_id int not null references members(id) on delete cascade,
    created_at timestamptz not null default now()
  )`,
];

export async function migrate(query) {
  for (const sql of SCHEMA) await query(sql);
}

export function makeQuery(client) {
  return async (sql, params = []) => {
    const res = await client.query(sql, params);
    return Array.isArray(res) ? res : res.rows;
  };
}
