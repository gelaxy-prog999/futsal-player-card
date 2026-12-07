import { randomBytes, createHash } from 'node:crypto';

export function newToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export async function memberByToken(query, token) {
  if (!token || typeof token !== 'string') return null;
  const rows = await query('select id, name, is_admin from members where token_hash = $1 and active', [hashToken(token)]);
  return rows[0] || null;
}
