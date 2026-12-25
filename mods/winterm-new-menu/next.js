// 한 탭 4칸, 2×2 격자: 위 [1, 2] / 아래 [3, 4]. 전부 반으로 가르기만 한다.
// 가장 넓은 창(비슷하면 왼쪽)을 가른다. 세로로 길면 아래로, 가로로 길면 오른쪽으로(글자 칸은 약 6×14px).
// 닫아서 생긴 빈자리도 가장 넓은 창이라 같은 규칙으로 채워진다
// 크기를 모를 때 쓰는 표: FALLBACK[지금 창 수] = [panes() 순서의 자리, 방향]
const FALLBACK = [null, [0, "right"], [0, "down"], [2, "down"]];

export function nextSpot(all, terms) {
  const tab = all.find(p => p.focused)?.tab, here = all.filter(p => p.tab === tab);
  const spot = FALLBACK[here.length];
  if (!spot || here.some(p => p.zoomed)) return null;
  const at = (i, place) => ({ pane: here[i].pane, place });
  const sizes = here.map(p => terms.find(t => t.address === p.terminal));
  if (!sizes.every(s => s?.cols && s?.rows)) return at(...spot);
  const area = sizes.map(s => s.cols * s.rows);
  const i = area.findIndex(a => a >= Math.max(...area) * 0.9);
  return at(i, sizes[i].rows * 14 > sizes[i].cols * 6 * 0.9 ? "down" : "right");
}
