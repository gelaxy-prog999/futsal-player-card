import { randomBytes, createHash } from 'node:crypto';

export function newToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

// 4자리만으로 사람을 찾아야 하므로 사람별 소금 없이 앱 공통 접두어로만 변환한다.
export function hashPin4(pin) {
  return createHash('sha256').update(`futsal-pin4:${pin}`).digest('hex');
}

// 개인 링크 토큰이나 번호 로그인으로 만든 세션 토큰 둘 다 받는다.
// 개인 링크 토큰(관리자면 매니저 권한) 또는 4자리 로그인 세션(고른 역할대로)을 받는다.
export async function memberByToken(query, token) {
  if (!token || typeof token !== 'string') return null;
  const h = hashToken(token);
  const linked = await query('select id, name, is_admin from members where active and token_hash = $1', [h]);
  if (linked[0]) {
    const m = linked[0];
    return { id: m.id, name: m.name, is_admin: m.is_admin, role: m.is_admin ? 'manager' : 'player' };
  }
  const rows = await query(
    `select m.id, m.name, m.is_admin, s.role from sessions s join members m on m.id = s.member_id
      where s.token_hash = $1 and m.active`, [h]);
  const m = rows[0];
  if (!m) return null;
  const manager = m.role === 'manager' && m.is_admin;
  return { id: m.id, name: m.name, is_admin: manager, role: manager ? 'manager' : 'player' };
}
