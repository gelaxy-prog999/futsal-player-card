// 평가 기간. 모든 시각은 한국 시간(UTC+9, 서머타임 없음) 기준.
const KST_MS = 9 * 3600 * 1000;

function dateStr(d) {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}

// 한국 시간의 날짜·시각을 실제 시점(Date)으로 바꾼다.
function kstToDate(date, time = '00:00', addDays = 0) {
  const [y, mo, d] = dateStr(date).split('-').map(Number);
  const [h, mi] = String(time).split(':').map(Number);
  return new Date(Date.UTC(y, mo - 1, d + addDays, h, mi) - KST_MS);
}

// 평가는 경기 시작 1시간 뒤에 열리고 4시간 뒤에 닫힌다.
export const OPEN_AFTER_H = 1;
export const CLOSE_AFTER_H = 4;
export function ratingWindow(matchDate, startTime = '20:00') {
  const start = kstToDate(matchDate, startTime).getTime();
  return {
    opensAt: new Date(start + OPEN_AFTER_H * 3600 * 1000),
    closesAt: new Date(start + CLOSE_AFTER_H * 3600 * 1000),
  };
}

export function windowState(matchup, now) {
  if (matchup.status === 'cancelled') return 'cancelled';
  const { opensAt, closesAt } = ratingWindow(matchup.match_date, matchup.start_time);
  if (now < opensAt) return 'before';
  if (now >= closesAt) return 'closed';
  return 'open';
}

export function nextWednesday(now, startTime = '20:00') {
  const kst = new Date(now.getTime() + KST_MS);
  const dow = kst.getUTCDay();
  let add = (3 - dow + 7) % 7;
  const today = kst.toISOString().slice(0, 10);
  if (add === 0 && now >= kstToDate(today, startTime)) add = 7;
  const d = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + add));
  return d.toISOString().slice(0, 10);
}

export function kstToday(now) {
  return new Date(now.getTime() + KST_MS).toISOString().slice(0, 10);
}
