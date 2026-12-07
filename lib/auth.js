import { randomBytes, createHash } from 'node:crypto';

export function newToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function hashPin(memberId, pin) {
  return createHash('sha256').update(`pin:${memberId}:${pin}`).digest('hex');
}

// 개인 링크 토큰이나 번호 로그인으로 만든 세션 토큰 둘 다 받는다.
export async function memberByToken(query, token) {
  if (!token || typeof token !== 'string') return null;
  const h = hashToken(token);
  const rows = await query(
    `select m.id, m.name, m.is_admin from members m
      where m.active and (m.token_hash = $1 or exists (select 1 from sessions s where s.token_hash = $1 and s.member_id = m.id))`, [h]);
  return rows[0] || null;
}
