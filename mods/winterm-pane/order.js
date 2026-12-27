// pane 과 같은 탭의 창들, 화면 순서대로.
export function tabIds(all, pane) {
  const tab = all.find(p => p.pane === pane)?.tab;
  return all.filter(p => p.tab === tab).map(p => p.pane);
}

// 옮길 창(from)이 to 자리까지 가려면 차례로 자리를 바꿔야 하는 상대들. 다른 탭이면 null.
export function swaps(all, from, to) {
  const ids = tabIds(all, from);
  const a = ids.indexOf(from), b = ids.indexOf(to);
  if (a < 0 || b < 0) return null;
  return a < b ? ids.slice(a + 1, b + 1) : ids.slice(b, a).reverse();
}

// 창 자리들(제목줄이 잰 { x, y, w })을 테두리까지의 네모로. 아래에 다른 창이 있으면 그 위에서 끝난다
export function boxes(rects, floor) {
  return rects.map(r => r && {
    x: r.x - 1, y: r.y - 1, w: r.w + 2,
    h: Math.min(floor, ...rects.filter(o => o && o.y > r.y && o.x < r.x + r.w && r.x < o.x + o.w).map(o => o.y - 5)) - (r.y - 1),
  });
}

// 그 점이 들어 있는 자리 번호, 없으면 -1
export const slotAt = (slots, p) => slots.findIndex(s => s && p.x >= s.x && p.x < s.x + s.w && p.y >= s.y && p.y < s.y + s.h);

// 창을 대각선으로 넷으로: 가장 가까운 가장자리 쪽으로 끼워 넣는다
export function dock(to, p) {
  const x = (p.x - to.x) / to.w, y = (p.y - to.y) / to.h;
  return [["left", x], ["right", 1 - x], ["up", y], ["down", 1 - y]].sort((a, b) => a[1] - b[1])[0][0];
}

// 그 방향에 붙였을 때 창이 차지할 절반
export const half = (s, dir) => ({
  x: dir === "right" ? s.x + s.w / 2 : s.x, y: dir === "down" ? s.y + s.h / 2 : s.y,
  w: dir === "left" || dir === "right" ? s.w / 2 : s.w, h: dir === "up" || dir === "down" ? s.h / 2 : s.h,
});

// 제목줄을 끌어 놓은 곳이 위쪽 탭이면 그 탭 id, 탭 뒤의 + 면 "new" (30 = + 버튼 폭)
export function tabAt(bar, p) {
  if (!bar || !p || p.y < bar.y || p.y >= bar.y + bar.h || p.x < bar.x) return null;
  const end = bar.x + bar.ids.length * bar.tabw;
  if (p.x >= end) return p.x < end + 30 ? "new" : null;
  return bar.ids[Math.floor((p.x - bar.x) / bar.tabw)];
}
