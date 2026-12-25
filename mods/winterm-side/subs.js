// 살아 있는 하위 터미널을 부모 주소별로 묶는다. 상태 보고가 없는 하위도 포함
export function subsByParent(terms) {
  const map = new Map();
  for (const k of terms) if (k.parent && k.state === "live") map.set(k.parent, [...(map.get(k.parent) ?? []), k]);
  return map;
}
