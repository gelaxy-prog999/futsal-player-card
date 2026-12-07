// 칭찬 항목, 스타일 축, 팀 색. 화면과 서버가 같이 쓴다.
export const TRAITS = [
  { id: 'mood', text: '분위기를 좋게 만들어요', label: '분위기 메이커', grp: 'vibe' },
  { id: 'team', text: '이타적인 플레이를 해요', label: '이타적인', grp: 'vibe' },
  { id: 'manner', text: '매너가 좋아요', label: '매너 좋은', grp: 'vibe' },
  { id: 'hustle', text: '열심히 뛰어요', label: '성실한', grp: 'vibe' },
  { id: 'cheer', text: '칭찬을 많이 해요', label: '응원단장', grp: 'vibe' },
  { id: 'again', text: '다음에도 같이 차고 싶어요', label: '같이 차고 싶은', grp: 'vibe' },
  { id: 'def', text: '수비를 잘 해요', label: '수비의 벽', grp: 'play', axis: 'def' },
  { id: 'pass', text: '패스를 잘 해요', label: '패서', grp: 'play', axis: 'pass' },
  { id: 'org', text: '경기 조율을 잘 해요', label: '조율자', grp: 'play', axis: 'pass' },
  { id: 'att', text: '공격을 잘 해요', label: '공격수', grp: 'play', axis: 'att' },
  { id: 'goal', text: '골을 잘 넣어요', label: '골잡이', grp: 'play', axis: 'att' },
  { id: 'drib', text: '드리블을 잘 해요', label: '드리블러', grp: 'play', axis: 'drib' },
  { id: 'stam', text: '체력이 좋아요', label: '엔진', grp: 'play', axis: 'stam' },
];
export const TRAIT_IDS = new Set(TRAITS.map((t) => t.id));
export const AXES = ['att', 'def', 'drib', 'pass', 'stam'];
export const COLORS = [
  { id: 'blue', name: '블루' },
  { id: 'yellow', name: '옐로' },
  { id: 'green', name: '그린' },
];
export const POSITIONS = ['공격', '수비', '측면', '중앙', '어디든'];
export const FEET = ['오른발', '왼발', '양발'];
