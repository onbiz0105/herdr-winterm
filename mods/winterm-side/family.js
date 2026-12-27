// 상태표시줄 순서: 하위 터미널은 부모 바로 오른쪽. 부모끼리의 순서는 그대로라서 숨긴 부모는 맨 오른쪽에 남는다
// order 는 카드에서 끌어 정한 하위끼리의 순서(wt.sub_order). 없는 것은 뒤에
export function family(items, parentOf, keyOf, order = []) {
  const rank = x => { const i = order.indexOf(keyOf(x)); return i < 0 ? order.length : i; };
  const keys = new Set(items.map(keyOf)), kids = new Map(), heads = [];
  for (const x of items) {
    const p = parentOf(x);
    if (p && keys.has(p)) kids.set(p, [...(kids.get(p) ?? []), x]);
    else heads.push(x);
  }
  const walk = x => [x, ...[...(kids.get(keyOf(x)) ?? [])].sort((a, b) => rank(a) - rank(b)).flatMap(walk)];
  return heads.flatMap(walk);
}
