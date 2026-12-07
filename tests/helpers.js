import { PGlite } from '@electric-sql/pglite';
import { migrate, makeQuery } from '../lib/db.js';

export async function testDb() {
  const query = makeQuery(new PGlite());
  await migrate(query);
  return query;
}

// 테스트용 가짜 명단 (실제 팀원 이름은 저장소에 두지 않는다)
export const ROSTER = [
  { name: '관리자A', isAdmin: true }, { name: '관리자B', isAdmin: true }, { name: '관리자C', isAdmin: true }, { name: '관리자D', isAdmin: true },
  ...Array.from({ length: 16 }, (_, i) => ({ name: `선수${String(i + 1).padStart(2, '0')}`, isAdmin: false })),
];
