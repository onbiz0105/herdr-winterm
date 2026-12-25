// 화면에서 읽는 순서(탭별로, 윗줄 왼쪽→오른쪽, 그다음 아랫줄).
// 창 자리(rect)는 마우스를 움직여야 적힌다. 아직 모르면: 닫기만 한 경우는 직전 순서를 그대로,
// 새로 연 경우는 정해 둔 여는 순서의 모양(next.js)으로 안다. READ[창 수] = panes() 자리를 읽는 순서로
const READ = [[], [0], [0, 1], [0, 2, 1], [0, 2, 1, 3], [0, 2, 4, 1, 3], [0, 2, 4, 1, 3, 5], [0, 3, 5, 1, 2, 4, 6]];
const last = new Map();

export function reading(all, rect) {
  return [...new Set(all.map(p => p.tab))].flatMap(tab => {
    const ids = all.filter(p => p.tab === tab).map(p => p.pane), rs = ids.map(rect), before = last.get(tab);
    let out;
    if (rs.every(Boolean)) out = ids.map((id, i) => [id, rs[i]]).sort(([, a], [, b]) => Math.round(a.y / 10) - Math.round(b.y / 10) || a.x - b.x).map(([id]) => id);
    else if (before && ids.every(id => before.includes(id))) out = before.filter(id => ids.includes(id));
    else out = READ[ids.length]?.map(i => ids[i]) ?? ids;
    last.set(tab, out);
    return out;
  });
}
