// 상태표시줄 순서: 끌어서 정한 순서(saved)를 따르되, 같은 탭의 창끼리는 화면 순서(items 순서)를 지킨다
export function arrange(items, saved, keyOf, groupOf) {
  const at = x => { const i = saved.indexOf(keyOf(x)); return i < 0 ? saved.length + items.indexOf(x) : i; };
  const out = [...items].sort((a, b) => at(a) - at(b));
  for (const group of new Set(items.map(groupOf))) {
    if (group == null) continue;
    const mine = items.filter(x => groupOf(x) === group);
    let n = 0;
    out.forEach((x, i) => { if (groupOf(x) === group) out[i] = mine[n++]; });
  }
  return out;
}

export function moveTo(keys, key, to) {
  const rest = keys.filter(k => k !== key);
  rest.splice(to, 0, key);
  return rest;
}
