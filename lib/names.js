// 이름 고르기 화면에 보일 짧은 이름: 한글 2~3자는 첫 글자(성)를 빼고, 4자는 두 글자를 뺀다.
export function givenName(name) {
  if (!/^[가-힣]{2,4}$/.test(name)) return name;
  return name.slice(name.length === 4 ? 2 : 1);
}

// 짧은 이름이 겹치면 그 사람들은 전체 이름으로 보이게 하고, 보이는 이름순으로 정렬
export function withShortNames(rows) {
  const count = new Map();
  for (const r of rows) count.set(givenName(r.name), (count.get(givenName(r.name)) || 0) + 1);
  return rows
    .map((r) => ({ id: r.id, name: r.name, short: count.get(givenName(r.name)) > 1 ? r.name : givenName(r.name) }))
    .sort((a, b) => a.short.localeCompare(b.short, 'ko'));
}
