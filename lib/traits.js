// 평가 항목: 성향(양자택일 2쌍) + 장점(경기 국면별 8개). 화면과 서버가 같이 쓴다.
export const TRAITS = [
  { id: 'fwd', text: '공격에 자주 올라가요', label: '공격형', grp: 'lean', pair: 'pos', axis: 'att' },
  { id: 'back', text: '뒤를 든든히 지켜요', label: '수비형', grp: 'lean', pair: 'pos', axis: 'def' },
  { id: 'dribbler', text: '직접 몰고 가요', label: '드리블러', grp: 'lean', pair: 'ball', axis: 'drib' },
  { id: 'passer', text: '빠르게 연결해요', label: '패서', grp: 'lean', pair: 'ball', axis: 'pass' },
  { id: 'shoot', text: '슈팅이 정확해요', grp: 'skill', phase: '공격', axis: 'att' },
  { id: 'beat', text: '1대1 돌파가 좋아요', grp: 'skill', phase: '공격', axis: 'drib' },
  { id: 'passing', text: '패스가 정확해요', grp: 'skill', phase: '연결', axis: 'pass' },
  { id: 'vision', text: '공간을 잘 봐요', grp: 'skill', phase: '연결', axis: 'pass' },
  { id: 'steal', text: '볼을 잘 뺏어요', grp: 'skill', phase: '수비', axis: 'def' },
  { id: 'cover', text: '커버·위치 선정이 좋아요', grp: 'skill', phase: '수비', axis: 'def' },
  { id: 'pace', text: '빨라요', grp: 'skill', phase: '피지컬', axis: 'stam' },
  { id: 'engine', text: '지치지 않아요', grp: 'skill', phase: '피지컬', axis: 'stam' },
];
export const PAIRS = [
  { id: 'pos', name: '위치', left: 'fwd', right: 'back' },
  { id: 'ball', name: '볼 처리', left: 'dribbler', right: 'passer' },
];
export const MAX_SKILLS = 2;
export const TRAIT_IDS = new Set(TRAITS.map((t) => t.id));
const BY_ID = new Map(TRAITS.map((t) => [t.id, t]));

// 한 사람에게 고른 항목이 규칙에 맞으면 null, 아니면 오류 문구
export function checkPicks(picks) {
  if (!Array.isArray(picks) || picks.some((t) => !TRAIT_IDS.has(t)) || new Set(picks).size !== picks.length) return '평가 항목이 올바르지 않아요';
  for (const p of PAIRS) if (picks.includes(p.left) && picks.includes(p.right)) return `${p.name}은 둘 중 하나만 고를 수 있어요`;
  if (picks.filter((t) => BY_ID.get(t).grp === 'skill').length > MAX_SKILLS) return `장점은 ${MAX_SKILLS}개까지 고를 수 있어요`;
  return null;
}
export const AXES = ['att', 'def', 'drib', 'pass', 'stam'];
export const COLORS = [
  { id: 'blue', name: '블루' },
  { id: 'yellow', name: '옐로' },
  { id: 'green', name: '그린' },
];
export const POSITIONS = ['공격', '수비', '측면', '중앙', '어디든'];
export const FEET = ['오른발', '왼발', '양발'];
