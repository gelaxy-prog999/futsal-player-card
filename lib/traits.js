// 평가 항목: 역할(1개) + 장점(경기 국면별 8개, 2개까지). 화면과 서버가 같이 쓴다.
export const TRAITS = [
  { id: 'finisher', text: '기회가 오면 골로 마무리해요', label: '피니셔', grp: 'role', axis: 'att' },
  { id: 'pivo', text: '앞에서 공을 받아 지키고 연결해요', label: '피보', grp: 'role', axis: 'hold' },
  { id: 'maker', text: '패스로 골 기회를 만들어요', label: '플레이메이커', grp: 'role', axis: 'pass' },
  { id: 'dribbler', text: '직접 몰고 수비를 뚫어요', label: '돌파형', grp: 'role', axis: 'drib' },
  { id: 'fixo', text: '뒤에서 막고 공격을 시작해요', label: '픽소', grp: 'role', axis: 'def' },
  { id: 'shoot', text: '슈팅이 정확해요', grp: 'skill', phase: '공격', axis: 'att' },
  { id: 'beat', text: '1대1 돌파가 좋아요', grp: 'skill', phase: '공격', axis: 'drib' },
  { id: 'passing', text: '패스가 정확해요', grp: 'skill', phase: '연결', axis: 'pass' },
  { id: 'vision', text: '공간을 잘 봐요', grp: 'skill', phase: '연결', axis: 'pass' },
  { id: 'steal', text: '볼을 잘 뺏어요', grp: 'skill', phase: '수비', axis: 'def' },
  { id: 'cover', text: '커버·위치 선정이 좋아요', grp: 'skill', phase: '수비', axis: 'def' },
  { id: 'pace', text: '빨라요', grp: 'skill', phase: '피지컬', axis: 'stam' },
  { id: 'engine', text: '지치지 않아요', grp: 'skill', phase: '피지컬', axis: 'stam' },
];
export const MAX_ROLES = 1;
export const MAX_SKILLS = 2;
export const TRAIT_IDS = new Set(TRAITS.map((t) => t.id));
const BY_ID = new Map(TRAITS.map((t) => [t.id, t]));

// 한 사람에게 고른 항목이 규칙에 맞으면 null, 아니면 오류 문구
export function checkPicks(picks) {
  if (!Array.isArray(picks) || picks.some((t) => !TRAIT_IDS.has(t)) || new Set(picks).size !== picks.length) return '평가 항목이 올바르지 않아요';
  const n = (grp) => picks.filter((t) => BY_ID.get(t).grp === grp).length;
  if (n('role') > MAX_ROLES) return `역할은 ${MAX_ROLES}개만 고를 수 있어요`;
  if (n('skill') > MAX_SKILLS) return `장점은 ${MAX_SKILLS}개까지 고를 수 있어요`;
  return null;
}
export const AXES = ['att', 'hold', 'pass', 'drib', 'def', 'stam'];
export const COLORS = [
  { id: 'blue', name: '블루' },
  { id: 'yellow', name: '옐로' },
  { id: 'green', name: '그린' },
];
export const POSITIONS = ['공격', '수비', '측면', '중앙', '어디든'];
export const FEET = ['오른발', '왼발', '양발'];
