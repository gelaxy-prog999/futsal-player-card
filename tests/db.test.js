import test from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../lib/db.js';
import { testDb } from './helpers.js';

test('migrate: 두 번 해도 괜찮고 테이블 7개', async () => {
  const query = await testDb();
  await migrate(query);
  const rows = await query("select table_name from information_schema.tables where table_schema='public' order by table_name");
  assert.deepEqual(rows.map((r) => r.table_name), ['app_meta', 'login_attempts', 'matchup_players', 'matchups', 'members', 'ratings', 'sessions']);
});

test('matchup_players: 팀원과 용병 중 하나만', async () => {
  const query = await testDb();
  const [m] = await query("insert into members(name) values ('가') returning id");
  const [mu] = await query("insert into matchups(match_date, team_count) values ('2026-12-09', 2) returning id");
  await query('insert into matchup_players(matchup_id, team_index, color, member_id) values ($1,0,$2,$3)', [mu.id, 'blue', m.id]);
  await query('insert into matchup_players(matchup_id, team_index, color, guest_name) values ($1,0,$2,$3)', [mu.id, 'blue', '용병 1']);
  await assert.rejects(query('insert into matchup_players(matchup_id, team_index, color, member_id, guest_name) values ($1,0,$2,$3,$4)', [mu.id, 'blue', m.id, 'x']));
  await assert.rejects(query('insert into matchup_players(matchup_id, team_index, color) values ($1,0,$2)', [mu.id, 'blue']));
});

